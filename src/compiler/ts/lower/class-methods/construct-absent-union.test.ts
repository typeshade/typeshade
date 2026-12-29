import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../../../core/oracle.js';
import { bothTake } from '../../../../testing/both-halves.js';
import { typescriptValue } from '../../../../testing/typescript-value.js';
import { compile } from '../../compile.js';

const DECLARED = `"use typeshade";
type K = 'a' | 'b';
class C { v: f32 = 3.; }
class E { r: i32 | f32 | undefined; k: K | f32 | undefined; s: C | f32 | undefined; }
`;

const run = (source: string, x: number): unknown => {
  bothTake(source);
  return compileModule(compile(source).module!).fns['f']!(x);
};

const runsAsTypeScript = (declared: string, body: string): void => {
  const source = `${DECLARED}${declared}\nexport function f(x: f32): f32 { ${body} }\n`;
  for (const x of [0.5, 2]) expect(run(source, x)).toBe(typescriptValue(source, 'f', [x]));
};

describe('a union field with no initializer starts as undefined', () => {
  for (const [name, declared, body] of [
    [
      'whatever its members are',
      '',
      `const e = new E(); return (e.r === undefined ? 1. : 2.) + (e.k === undefined ? 10. : 20.) + (e.s === undefined ? 100. : 200.);`,
    ],
    ['so ?? gives the right side', '', 'const e = new E(); return (e.r ?? 5.) + 0.;'],
    [
      'until the constructor writes it',
      'class H { r: i32 | f32 | undefined; constructor(x: f32) { if (x > 1.) { this.r = x; } } }',
      'const e = new H(x); return e.r === undefined ? 1. : 2.;',
    ],
    [
      'in a derived class, a held object and a list',
      'class J extends E { q: i32 | f32 | undefined; }\nclass Q { e: E = new E(); }',
      'const j = new J(); const q = new Q(); const a = [new E(), new E()]; return (j.q === undefined && j.r === undefined ? 1. : 2.) + (q.e.r === undefined ? 10. : 20.) + (a[1].r === undefined ? 100. : 200.);',
    ],
    [
      'in a generic class',
      'class T<V> { r: V | f32 | undefined; }',
      'const e = new T<i32>(); return e.r === undefined ? 1. : 2.;',
    ],
    [
      'beside null',
      'class N { r: i32 | f32 | null | undefined; }',
      'const e = new N(); return e.r === undefined ? 1. : e.r === null ? 3. : 2.;',
    ],
  ] as const)
    it(name, () => runsAsTypeScript(declared, body));

  it('in a module array on each side of the large-zero limit', () => {
    for (const size of [13000, 14000]) {
      const source = `${DECLARED}class U { r: i32 | f32 | undefined; }
let g = array<U, ${size}>();
export function f(x: f32): f32 { return g[2].r === undefined ? 1. : 2.; }
`;
      expect(run(source, 0.5)).toBe(1);
    }
  });

  it('beside a large array of the same type that is filled with its first member', () => {
    for (const lines of [
      ['const c = array<U, 20000>();', 'const b = new Array(20000).fill({ r: 0 } as U);'],
      ['const b = new Array(20000).fill({ r: 0 } as U);', 'const c = array<U, 20000>();'],
    ]) {
      const source = `${DECLARED}class U { r: i32 | f32 | undefined; }
@fragment export function f(uv: location<0, vec2>): location<0, vec4> {
  ${lines.join('\n  ')}
  return vec4(b[3].r === undefined ? 1. : 2., c[3].r === undefined ? 1. : 2., 0., 1.);
}
`;
      bothTake(source);
      expect(compileModule(compile(source).module!).fns['f']!([0, 0])).toEqual([2, 1, 0, 1]);
    }
  });

  it('beside a matrix or a double, which the zero of a class does not spell', () => {
    for (const other of ['m: mat2x2 = mat2x2(vec2(1., 0.), vec2(0., 1.));', 'd: f64 = f64(1.);']) {
      const source = `${DECLARED}class M { ${other} r: i32 | f32 | undefined; }
export function f(x: f32): f32 { const e = new M(); if (x > 1.) { e.r = x; } return e.r === undefined ? 1. : 2.; }
`;
      expect([0.5, 2].map((x) => run(source, x))).toEqual([1, 2]);
    }
  });
});
