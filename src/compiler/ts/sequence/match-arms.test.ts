// Verifies: Rule 7.9 (docs/language-design.md; traced in reqs/).
import { describe, expect, it } from 'bun:test';
import type { ModuleDecl } from '../../../core/ir/nodes.js';
import { lowerForGlsl } from '../../../core/backends/glsl/lowering.js';
import { wgslBackend } from '../../../core/backends/wgsl.js';
import { compileModuleJs } from '../../../core/cpu-codegen.js';
import { emitModuleLowered } from '../../../core/emit.js';
import { compileModule } from '../../../core/oracle.js';
import { inline } from '../../../emit-prod.js';
import { bothTake } from '../../../testing/both-halves.js';

const program = (body: string): string => `"use typeshade";
let s: f32 = 0.;
function g(z: f32): f32 { s = s * 10. + z; return z; }
function twice(a: f32, b: f32): f32 { g(8.); return a * 2. + b; }
function less(a: f32, b: f32): f32 { return a - b; }
function one(i: i32): i32 { g(7.); return 1; }
function none(i: i32): i32 { return 0; }
function t(x: f32): vec2 {
  const held: (a: f32, b: f32) => f32 = x > 2. ? twice : less;
  const at: (i: i32) => i32 = x > 2. ? one : none;
  let xs: array<f32, 2> = [0., 0.];
  let r: f32 = 0.;
  ${body}
  return vec2(r + xs[0] * 10. + xs[1], s);
}
@fragment export function fs(x: location<0, f32>): vec4 { return vec4(t(x), 0., 1.); }
`;

const CASES: readonly (readonly [string, string, number, number, number, number])[] = [
  ['a held call in an argument of itself', 'r = held(6., held(1., g(6.)));', 20, 688, 11, 6],
  [
    'three held calls, one in the other',
    'r = held(g(1.), held(g(2.), held(g(3.), g(4.))));',
    16,
    1234888,
    -2,
    1234,
  ],
  ['a read on each side of a held call', 'r = s + held(1., g(6.)) + s;', 76, 68, 1, 6],
  ['a held call in the index of a store', 'xs[at(1)] = s;', 7, 7, 0, 0],
  [
    'a held call in one arm of a choice',
    'r = (x > 1. ? held(1., held(2., g(3.))) : g(5.)) + g(4.);',
    13,
    3884,
    6,
    34,
  ],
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
});
