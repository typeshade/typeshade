import { describe, expect, it } from 'bun:test';
import { hostFace } from '../host-face.js';

const GENERIC = 'export class P<T> { a: T; constructor(a: T) { this.a = a; } }';

const viewOf = (body: string, readDocument?: (path: string) => string | undefined): string => {
  const face = hostFace(`"use typeshade";\n${body}`, {
    fileName: '/a/m.shade.ts',
    runtime: 'typeshade/runtime',
    ...(readDocument ? { readDocument } : {}),
  });
  expect(face.diagnostics).toEqual([]);
  return face.view!;
};

describe('an exported alias in the host view is another name for its target (Rule 4.2)', () => {
  it('an instance of a generic class', () => {
    const view = viewOf(`${GENERIC}
export type Out = P<f32>;
export function g(x: Out): Out { return x; }`);
    expect(view).toContain('export type Out = { a: f32 };');
    expect(view).toContain('export declare function g(x: Out): Out;');
  });

  it('an alias that has the joined name of another instance', () => {
    const view = viewOf(`${GENERIC}
export type P_f32 = P<i32>;
export function g(x: P_f32): P_f32 { return x; }
export function f(): f32 { return new P<f32>(1.).a; }`);
    expect(view).toContain('export type P_f32 = { a: i32 };');
    expect(view).toContain('export declare function g(x: P_f32): P_f32;');
  });

  it('an exported class keeps its name and its methods in a signature', () => {
    const view = viewOf(`export class S { a: f32 = 1.; two(): f32 { return this.a * 2.; } }
export type T = S;
export function g(x: T): T { return x; }`);
    expect(view).toContain('export type T = S;');
    expect(view).toContain('export declare function g(x: S): S;');
  });

  it('an alias written before the class that it names', () => {
    const view = viewOf(`export type T = S;
export class S { a: f32 = 1.; }
export function g(x: T): T { return x; }`);
    expect(view).toContain('export type T = S;');
    expect(view).toContain('export declare function g(x: S): S;');
  });

  it('two aliases of a class that the module does not export', () => {
    const view = viewOf(`class S { a: f32 = 1.; }
export type T = S;
export type U = T;
export function g(x: U): T { return x; }`);
    expect(view).toContain('export type T = { a: f32 };');
    expect(view).toContain('export type U = T;');
    expect(view).toContain('export declare function g(x: T): T;');
  });

  it('a class of another file', () => {
    const view = viewOf(
      `import { S } from './s.shade.ts';
export type T = S;
export function g(x: T): T { return x; }`,
      (path) =>
        path.endsWith('s.shade.ts')
          ? '"use typeshade";\nexport class S { a: f32 = 1.; }'
          : undefined,
    );
    expect(view).toContain('export type T = { a: f32 };');
    expect(view).toContain('export declare function g(x: T): T;');
  });

  it('an abstract class stays the type of the alias', () => {
    const view = viewOf(`export abstract class S { a: f32 = 1.; two(): f32 { return this.a * 2.; } }
export class D extends S { b: f32 = 1.; }
export type T = S;
export function g(x: T): f32 { return x.a; }`);
    expect(view).toContain('export type T = S;');
    expect(view).toContain('export declare function g(x: S): f32;');
  });

  it('an alias that hides a library type leaves that type to its fields', () => {
    const view = viewOf(`class S { v: vec4f; w: f32 = 1.; }
export type vec4 = S;
export function g(x: vec4): f32 { return x.w; }`);
    expect(view).toContain('vec4 as vec4_');
    expect(view).toContain('export type vec4 = { v: vec4_; w: f32 };');
    expect(view).toContain('export declare function g(x: vec4): f32;');
  });

  it('an alias of anything but a struct stays never', () => {
    const view = viewOf(`class A { a: f32 = 1.; }
class B { b: f32 = 1.; }
export type Scalar = f32;
export type Either = A | B;
export type Maybe = A | undefined;
export type Call = (x: f32) => f32;
export function g(x: f32): f32 { return x; }`);
    for (const name of ['Scalar', 'Either', 'Maybe', 'Call'])
      expect(view).toContain(`export type ${name} = never;`);
    expect(view.match(/it is not a struct, and a host view names a struct only/g)).toHaveLength(4);
  });
});
