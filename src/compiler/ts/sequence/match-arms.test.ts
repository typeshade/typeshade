// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { lowerForGlsl } from '../../../core/backends/glsl/lowering.js';
import { wgslBackend } from '../../../core/backends/wgsl.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { emitModuleLowered } from '../../../core/emit.js';
import { compileModule } from '../../../core/oracle.js';
import { inline } from '../../../emit-prod.js';
import { bothRefuse, bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";
let s: f32 = 0.;
function g(z: f32): f32 { s = s * 10. + z; return z; }
function twice(a: f32, b: f32): f32 { g(8.); return a * 2. + b; }
function less(a: f32, b: f32): f32 { return a - b; }
function one(i: i32): i32 { g(7.); return 1; }
function none(i: i32): i32 { return 0; }
interface P { a: f32 }
const KEPT: P = { a: 1. };
function adds(p: P, z: f32): f32 { p.a += z; return p.a; }
function reads(p: P, z: f32): f32 { return p.a * z; }
function t(x: f32): vec2 {
  const held: (a: f32, b: f32) => f32 = x > 2. ? twice : less;
  const at: (i: i32) => i32 = x > 2. ? one : none;
  const into: (p: P, z: f32) => f32 = x > 2. ? adds : reads;
  let ps: array<P, 2> = [{ a: 2. }, { a: 3. }];
  let i = 0;
  const next = (): f32 => { i += 1; return g(4.); };
  let xs: array<f32, 2> = [0., 0.];
  let r: f32 = 0.;
  ${body}
  return vec2(r + xs[0] * 10. + xs[1] + ps[0].a * 100. + ps[1].a * 1000., s);
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(t(x), 0., 1.); }
`;

const CASES: readonly (readonly [string, string, number, number, number, number])[] = [
  ['a held call in an argument of itself', 'r = held(6., held(1., g(6.)));', 3220, 688, 3211, 6],
  [
    'three held calls, one in the other',
    'r = held(g(1.), held(g(2.), held(g(3.), g(4.))));',
    3216,
    1234888,
    3198,
    1234,
  ],
  ['a read on each side of a held call', 'r = s + held(1., g(6.)) + s;', 3276, 68, 3201, 6],
  ['a held call in the index of a store', 'xs[at(1)] = s;', 3207, 7, 3200, 0],
  [
    'a held call in one arm of a choice',
    'r = (x > 1. ? held(1., held(2., g(3.))) : g(5.)) + g(4.);',
    3213,
    3884,
    3206,
    34,
  ],
  ['an element whose index a later argument changes', 'r = into(ps[i], next());', 3606, 4, 3208, 4],
  ['an element whose index is a call', 'r = into(ps[at(1)], next());', 7207, 74, 3208, 4],
];

describe('a call in an arm of a held function value runs once, where the arm runs (issue 2932)', () => {
  for (const [label, body, ...want] of CASES)
    it(label, () => {
      const { module } = bothTake(program(body)).result;
      const results = (m: ModuleDecl, make: typeof compileModule | typeof compileModuleJs) =>
        [3, 1.5].flatMap((x) => (make(m).fns.fs!([x]) as number[]).slice(0, 2));
      const lowered = [
        emitModuleLowered(module, wgslBackend, undefined, 'O0').lowered,
        emitModuleLowered(module, wgslBackend, { plugins: [inline()] }, 'O2').lowered,
        lowerForGlsl(module),
      ];
      for (const m of [module, ...lowered])
        for (const make of [compileModule, compileModuleJs])
          expect(results(m, make), make.name).toEqual(want);
    });
  it('refuses a candidate that writes an object which is no place of its caller', () => {
    const writes = `"adds" writes its parameter "p", the caller's object (p: P), and `;
    bothRefuse(
      program('r = into(KEPT, g(1.));'),
      'TS8073',
      `${writes}"KEPT" is a module const; declare it with let.`,
    );
  });
  it('takes a candidate that writes a parameter, whose caller then holds the write', () => {
    const { module } = bothTake(
      `${program('r = via(ps[0], x);')}function via(p: P, x: f32): f32 {
  const h: (p: P, z: f32) => f32 = x > 2. ? adds : reads; return h(p, g(1.)); }\n`,
    ).result;
    for (const make of [compileModule, compileModuleJs]) {
      expect(make(module).fns.fs!([3])).toEqual([3303, 1, 0, 1]);
      expect(make(module).fns.fs!([1.5])).toEqual([3202, 1, 0, 1]);
    }
  });
});
