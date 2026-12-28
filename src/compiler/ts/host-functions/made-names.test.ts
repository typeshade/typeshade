// Verifies: Rule 6.12

import { describe, expect, it } from 'bun:test';
import { reflect } from '../../../core/reflect.js';
import { bothTake } from '../../../testing/both-halves.js';

const D = '"use typeshade";\n';

const taken = (host: string, decls: string, value: string) => {
  const { result } = bothTake(
    `${D}declare function ${host}(x: f32): f32;
${decls}
@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(${value} + ${host}(q)); }
`,
    { allowedWarnings: ['Backend emit failed: the module needs host symbols'] },
  );
  expect(reflect(result.module).requires.map((r) => r.wgsl)).toEqual([host]);
  for (const text of [result.wgsl!, result.glsl!.fragment]) expect(text).toContain(`${host}(q)`);
  return result;
};

describe('a name that the compiler makes gives way to a host function (D2)', () => {
  const rows: readonly (readonly [string, string, string, string])[] = [
    ['a generic copy', 'g_f32', 'function g<T>(x: T): T { return x; }', 'g(q)'],
    [
      'a copy of a generic class',
      'P_f32',
      'class P<T> { a: T; constructor(a: T) { this.a = a; } }',
      'new P<f32>(1.).a',
    ],
    ['an enum member', 'E_A', 'enum E { A, B }', 'f32(E.A)'],
    ['a static constant', 'C_s', 'class C { static s: f32 = 2.; }', 'C.s'],
    [
      'a static variable',
      'C_s',
      'class C { static s: f32 = 2.; static f(): f32 { C.s += 1.; return C.s; } }',
      'C.f()',
    ],
    [
      'a namespace function',
      'N_f',
      'namespace N { export function f(x: f32): f32 { return x; } }',
      'N.f(q)',
    ],
    ['a namespace constant', 'N_K', 'namespace N { export const K = 2.; }', 'N.K'],
    ['a method', 'C_m', 'class C { a: f32 = 1.; m(): f32 { return this.a; } }', 'new C().m()'],
    ['a constructor', 'C_new', 'class C { a: f32; constructor() { this.a = 1.; } }', 'new C().a'],
    ['a static method', 'C_f', 'class C { static f(x: f32): f32 { return x; } }', 'C.f(q)'],
    [
      'a getter',
      'C_get_v',
      'class C { a: f32 = 1.; get v(): f32 { return this.a; } }',
      'new C().v',
    ],
    [
      'a local function',
      'k_g',
      'function k(x: f32): f32 { function g(y: f32): f32 { return y; } return g(x); }',
      'k(q)',
    ],
  ];
  for (const [name, host, decls, value] of rows) {
    it(`as ${name}, in both halves`, () => {
      taken(host, decls, value);
    });
  }

  it('and the evaluated value of the rest of the module is the same', () => {
    const { result } = bothTake(`${D}declare function E_A(x: f32): f32;
enum E { A = 3, B }
export function g(): i32 { return E.A + E.B; }
`);
    expect(result.eval('g', [])).toBe(7);
  });

  it('across two files, where the host is declared in the imported one', () => {
    const files: Readonly<Record<string, string>> = {
      'lib.shade.ts': `${D}export declare function g_f32(x: f32): f32;\n`,
    };
    const { result } = bothTake(
      `${D}import { g_f32 } from './lib.shade.ts';
function g<T>(x: T): T { return x; }
@fragment export function fs(q: location<0, f32>): location<0, vec4> { return vec4(g(q) + g_f32(q)); }
`,
      {
        fileName: '/app/a.shade.ts',
        compile: { readDocument: (f) => files[f.replace(/^.*\//, '')] },
      },
    );
    expect(result.wgsl).toContain('g_f32(q)');
    expect(reflect(result.module).requires.map((r) => r.wgsl)).toEqual(['g_f32']);
  });
});
