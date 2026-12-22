// Verifies: Rule 8.9
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothRefuse, bothTake } from '../../../../testing/both-halves.js';
import { withSharedApi } from '../../program/session.js';

function typescriptValue(source: string): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, () => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return exports['f']!();
}

const head = '"use typeshade"\ninterface I { m: f32 }\ninterface H { n: f32 }\n';
const wrong = 'function mk<T>(t: T, h: H): I { return h; }\n';
const mismatch = 'Function "mk" return type mismatch: declared I, got H.';

describe('the instance of a generic function checks its return type at every use (issue #2463, Rule 8.9)', () => {
  const refused: readonly (readonly [string, string])[] = [
    [
      'a field of the call, the form of the issue',
      'export function f(): f32 { return mk(1., { n: 3. }).m; }\n' +
        '@fragment export function fs(uv: location<0, vec2>): location<0, vec4> ' +
        '{ return vec4(f(), 0., 0., 1.); }\n',
    ],
    [
      'a field of the call in a comparison',
      'export function f(): f32 { return mk(1., { n: 3. }).m > 0. ? 1. : 0.; }\n',
    ],
    [
      'a field of the call in a loop',
      'export function f(): f32 { let s = 0.; for (let i = 0; i < 2; i++) { s += mk(1., { n: 3. }).m; } return s; }\n',
    ],
    [
      'the call as an array element',
      'export function f(): f32 { const a = [mk(1., { n: 3. })]; return a[0].m; }\n',
    ],
    [
      'two uses of one instance, a field first',
      'export function f(): f32 { return mk(1., { n: 3. }).m; }\n' +
        'export function g(): f32 { const o = mk(1., { n: 3. }); return o.m; }\n',
    ],
    [
      'two uses of one instance, a local first',
      'export function g(): f32 { const o = mk(1., { n: 3. }); return o.m; }\n' +
        'export function f(): f32 { return mk(1., { n: 3. }).m; }\n',
    ],
    [
      'two fields of one instance in one expression',
      'export function f(): f32 { return mk(1., { n: 3. }).m + mk(2., { n: 4. }).m; }\n',
    ],
  ];
  for (const [name, body] of refused) {
    it(`refuses the wrong struct once in both halves: ${name}`, () => {
      bothRefuse(head + wrong + body, 'TS8003', mismatch);
    });
  }

  it('refuses it as the same function without a type parameter is refused', () => {
    bothRefuse(
      head +
        'function mk(t: f32, h: H): I { return h; }\n' +
        'export function f(): f32 { return mk(1., { n: 3. }).m; }\n',
      'TS8003',
      mismatch,
    );
  });

  it('refuses a written location on a parameter of the instance made by a field read', () => {
    bothRefuse(
      head +
        'function mk<T>(t: T, h: location<0, H>): I { return { m: 1. }; }\n' +
        'export function f(): f32 { return mk(1., { n: 3. }).m; }\n',
      'TS8028',
      '"@location" does not apply to a parameter of a function that is not an entry: it marks an ' +
        "entry's input or output. Remove it.",
    );
  });

  it('refuses a signature the instance cannot have, made by a field read', () => {
    bothRefuse(
      head +
        'function mk<T>(t: T, h: H, q: any = 1.): I { return { m: 1. }; }\n' +
        'export function f(): f32 { return mk(1., { n: 3. }).m; }\n',
      'TS8002',
      'Keyword type "any" is not a TypeShade type.',
    );
  });

  it('refuses the wrong struct of a local function copied for its argument width', () => {
    bothRefuse(
      head +
        'export function f(): f32 { function w(t: number, h: H): I { return h; } ' +
        'const k: i32 = 1; return w(k, { n: 1. }).m; }\n',
      'TS8003',
      'Function "f_w_i32" return type mismatch: declared I, got H.',
    );
  });

  it('refuses the wrong struct of a local function copied for the function it is handed', () => {
    bothRefuse(
      head +
        'export function f(): f32 { function w(g: (x: f32) => f32, h: H): I { return h; } ' +
        'return w((x: f32) => x, { n: 1. }).m; }\n',
      'TS8003',
      'Function "f_w_f_g" return type mismatch: declared I, got H.',
    );
  });

  const taken: readonly (readonly [string, string])[] = [
    [
      'a struct of the written result',
      'function mk<T>(t: T, h: f32): I { return { m: h }; }\n' +
        'export function f(): f32 { return mk(1., 3.).m; }\n',
    ],
    [
      'the parameter of the written result',
      'function mk<T>(t: T, i: I): I { return i; }\n' +
        'export function f(): f32 { return mk(1., { m: 5. }).m + mk(2, { m: 1. }).m; }\n',
    ],
    [
      'a struct of a type parameter',
      'function id<T>(t: T): T { return t; }\n' +
        'export function f(): f32 { return id<I>({ m: 7. }).m; }\n',
    ],
    [
      'a local function copied for its argument width, used twice',
      'export function f(): f32 { function w(t: number, h: f32): I { return { m: h }; } ' +
        'const k: i32 = 1; return w(k, 2.).m + w(k, 3.).m; }\n',
    ],
  ];
  for (const [name, body] of taken) {
    it(`takes a right struct with the value TypeScript gives: ${name}`, () => {
      const source = head + body;
      const halves = bothTake(source);
      expect(halves.result.eval('f', [])).toBe(typescriptValue(source));
    });
  }
});
