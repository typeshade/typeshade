import { describe, expect, it } from 'bun:test';
import { lowerForGlsl } from '../../../core/backends/glsl/lowering.js';
import { wgslBackend } from '../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../core/emit.js';
import { compileModule } from '../../../core/oracle.js';
import { bothTake } from '../../../testing/both-halves.js';

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x), 0., 0., 1.); }';

const TWO_POINTERS = /&(cells_\w+)\[[^(]*&\1\[/;

function gives(source: string, want: number): void {
  const { result } = bothTake(`"use typeshade";\n${source}\n${ENTRY}\n`);
  const value = (m: typeof result.module): unknown =>
    (compileModule(m, { precision: 'f32' }).fns.fs!([3, 0]) as number[])[0];
  expect(value(result.module)).toBe(want);
  for (const level of ['O0', 'O1', 'O2'] as const)
    expect(value(emitModuleLowered(result.module, wgslBackend, undefined, level).lowered)).toBe(
      want,
    );
  expect(value(lowerForGlsl(result.module))).toBe(want);
  expect(result.wgsl).not.toMatch(TWO_POINTERS);
}

const START = 'let n = x; let q = 5.;';
const M = 'const o = { m(): f32 { return n; } };';
const END = 'return o.m() * 100. + n * 10. + q;';
const inT = (body: string): string => `function t(x: f32): f32 { ${body} }`;

const CASES: readonly (readonly [string, string, number])[] = [
  ['a method reads the variable', inT(`${START} ${M} [n, q] = [q, n]; ${END}`), 553],
  [
    'a getter reads it',
    inT(
      `${START} const o = { get m(): f32 { return n; } }; [q, n] = [n, q]; return o.m * 100. + n * 10. + q;`,
    ),
    553,
  ],
  [
    'a function value reads it',
    inT(
      `${START} const f = (a: f32): f32 => a + n; const g = f; [n, q] = [q, n]; return g(0.) * 100. + n * 10. + q;`,
    ),
    553,
  ],
  [
    'the method itself writes it',
    inT(`${START} const o = { m(): f32 { [n, q] = [q, n]; return n; } }; ${END}`),
    553,
  ],
  [
    'the function value itself writes it',
    inT(
      `${START} const f = (a: f32): f32 => { [n, q] = [q + a, n]; return n; }; const g = f; return g(1.) * 100. + n * 10. + q;`,
    ),
    663,
  ],
  [
    'a nested function writes it',
    inT(`${START} ${M} const sw = (): void => { [n, q] = [q, n]; }; sw(); ${END}`),
    553,
  ],
  [
    'a nested function writes both before the literal that reads both',
    inT(
      `${START} const sw = (): void => { [n, q] = [q, n]; }; sw(); const o = { m(): f32 { return n * 10. + q; } }; ${END}`,
    ),
    5353,
  ],
  ['a place in parentheses', inT(`${START} ${M} [(n)] = [q + 1.]; ${END}`), 665],
  [
    'a loop writes it after each read',
    inT(
      `let n = 1.; let q = 1.; ${M} let s = 0.; for (let i = 0; i < 4; i++) { s += o.m(); [n, q] = [n + q, n]; } return s * 100. + n;`,
    ),
    1108,
  ],
  [
    'a field of an object',
    `interface P { k: f32 }
function t(x: f32): f32 { const p: P = { k: x }; let q = 5.; const o = { m(): f32 { return p.k; } };
  [p.k, q] = [q, p.k]; return o.m() * 100. + p.k * 10. + q; }`,
    553,
  ],
  [
    'two elements of an array',
    inT(
      `const p: array<f32, 2> = [x, 4.]; const o = { m(): f32 { return p[0]; } }; [p[0], p[1]] = [p[1], p[0]]; return o.m() * 100. + p[0] * 10. + p[1];`,
    ),
    443,
  ],
  [
    'two components of a vector',
    inT(
      `let v = vec2(x, 5.); const o = { m(): f32 { return v.x; } }; [v.x, v.y] = [v.y, v.x]; return o.m() * 100. + v.x * 10. + v.y;`,
    ),
    553,
  ],
  [
    'another variable of the same name is written',
    inT(`${START} ${M} { let n = 1.; [n, q] = [q, n]; } ${END}`),
    331,
  ],
];

describe('a list assignment writes the variable that a function holds (OD-5, Rule 8.17)', () => {
  for (const [label, source, want] of CASES)
    it(label, () => {
      gives(source, want);
    });
});
