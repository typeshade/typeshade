import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { compileModule, type CpuValue } from '../../oracle.js';
import { emitModuleLowered, type EmitPlugin } from '../../emit.js';
import type { ModuleDecl } from '../../ir/index.js';
import { emitGlslModule } from '../glsl.js';
import { wgslBackend } from '../wgsl.js';
import { withSharedApi } from '../../../compiler/ts/program/session.js';

type Elem = 'f32' | 'u32' | 'i32';

const FOUR = [1.5, -2, 3, 8];
const INTS = [1, 2, 3, 8];

const CASES: readonly (readonly [string, string, string, Elem, readonly number[]])[] = [
  [
    'a constant copy read in a for-of loop',
    'B',
    `declare const B: storage<array<f32, 4>, "read">;
export function run(x: f32): f32 { const c = B.slice(); let s = x; for (const v of c) { s += v; } return s; }`,
    'f32',
    FOUR,
  ],
  [
    'a constant copy read at a computed index',
    'B',
    `declare const B: storage<array<f32, 4>, "read">;
export function run(x: f32): f32 { const c = B.slice(); let s = 0.0; for (let i = 0; i < 4; i++) { s = s * 2.0 + c[3 - i] * x; } return s; }`,
    'f32',
    FOUR,
  ],
  [
    'a copy that the function writes',
    'B',
    `declare const B: storage<array<f32, 4>, "read">;
export function run(x: f32): f32 { let c = B.slice(); c[1] = x; let s = 0.0; for (let i = 0; i < 4; i++) { s = s * 2.0 + c[i]; } return s + B[1] * 100.0; }`,
    'f32',
    FOUR,
  ],
  [
    'a copy handed to a function that writes it',
    'B',
    `declare const B: storage<array<u32, 4>, "read">;
function put(b: array<u32, 4>, i: u32): f32 { b[0] = b[0] + 5; return f32(b[i] + b[0]); }
export function run(x: f32): f32 { return put(B.slice(), 1) + f32(B[0]) * 100.0 + x; }`,
    'u32',
    INTS,
  ],
  [
    'a copy that a function returns',
    'B',
    `declare const B: storage<array<i32, 4>, "read">;
function all(): array<i32, 4> { return B.slice(); }
export function run(x: f32): f32 { let c = all(); c[2] = 9; return f32(c[2] * 100 + c[3] * 10 + B[2]) + x; }`,
    'i32',
    INTS,
  ],
  [
    'a copy assigned to a variable, twice',
    'B',
    `declare const B: storage<array<f32, 4>, "read">;
export function run(x: f32): f32 { let c: array<f32, 4> = [x, x, x, x]; let s = c[0]; c = B.slice(); c[0] = c[0] + s; s = c[0]; c = B.slice(); return s * 100.0 + c[0]; }`,
    'f32',
    FOUR,
  ],
  [
    'a binding named like the counter of the copy, beside a function named like the copy',
    'i',
    `declare const i: storage<array<f32, 4>, "read">;
function i_copy(x: f32): f32 { let k = x; for (let n = 0; n < 3; n++) { k = k * 2.0 + 1.0; } return k; }
export function run(x: f32): f32 { let c = i.slice(); c[1] = i_copy(x); return c[0] * 1000.0 + c[1] * 10.0 + c[3]; }`,
    'f32',
    FOUR,
  ],
  [
    'a binding named like the result of the copy',
    'xs',
    `declare const xs: storage<array<f32, 4>, "read">;
export function run(x: f32): f32 { let c = xs.slice(); c[1] = x; return c[0] * 100.0 + c[1] * 10.0 + c[3]; }`,
    'f32',
    FOUR,
  ],
  [
    'a copy of 300 elements',
    'B',
    `declare const B: storage<array<f32, 300>, "read">;
export function run(x: f32): f32 { let c = B.slice(); c[7] = x; let s = 0.0; for (let i = 0; i < 300; i++) { s = s + c[i]; } return s; }`,
    'f32',
    Array.from({ length: 300 }, (_, k) => k - 7),
  ],
  [
    'a parameter named like the binding, copied and then assigned',
    'B',
    `declare const B: storage<array<f32, 4>, "read">;
function g(B: array<f32, 4>): f32 { let c = B.slice(); c[0] = 1; B = [5, 5, 5, 5]; return c[1] + B[2]; }
export function run(x: f32): f32 { return g([x, x + 1, 3, 4]) + B[1] * 1000.0; }`,
    'f32',
    FOUR,
  ],
  [
    'a parameter named like the binding, written in place',
    'B',
    `declare const B: storage<array<f32, 4>, "read">;
function put(b: array<f32, 4>): f32 { b[1] = b[1] + 2.0; return b[1]; }
function g(B: array<f32, 4>): f32 { return put(B) + put(B) * 10.0 + B[1]; }
export function run(x: f32): f32 { let q: array<f32, 4> = [x, x + 1, 3, 4]; return g(q) + B[1] * 1000.0; }`,
    'f32',
    FOUR,
  ],
];

const X = 2.5;

function typescriptValue(source: string, binding: string, data: readonly number[]): number {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (x: number) => number> = {};
  new Function('exports', 'f32', binding, js)(exports, Math.fround, [...data]);
  return Math.fround(exports['run']!(X));
}

function oracleValue(m: ModuleDecl, binding: string, data: readonly number[]): CpuValue {
  const cpu = compileModule(m, { precision: 'f32' });
  cpu.setBinding(binding, [...data]);
  return cpu.fns['run']!(X);
}

const usesOutsideTheHelper = (glsl: string): number =>
  glsl.match(/\bB\b/g)!.length - 1 - (glsl.match(/_sfetch[UI]?\(B,/g) ?? []).length;

describe('a whole read of a read-only storage array on GLSL ES 3.00 (issue 2483)', () => {
  for (const [label, binding, program, , data] of CASES) {
    const source = `"use typeshade";\n${program}\n`;

    it(`keeps the TypeScript value at every level: ${label}`, () => {
      const { result } = bothTake(source);
      const expected = typescriptValue(source, binding, data);
      expect(oracleValue(result.module, binding, data)).toBe(expected);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        let seen: ModuleDecl | undefined;
        const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (seen = m) };
        emitModuleLowered(result.module, wgslBackend, { plugins: [capture] }, level);
        expect(oracleValue(seen!, binding, data)).toBe(expected);
      }
    });

    it(`reads the sampler through the fetch helper alone: ${label}`, () => {
      const glsl = emitGlslModule(bothTake(source).result.module, 'fragment');
      if (binding === 'B' && !program.includes('(B: ')) expect(usesOutsideTheHelper(glsl)).toBe(0);
      expect(glsl).not.toMatch(new RegExp(`\\b${binding}\\[|= ${binding};|return ${binding};`));
    });
  }

  it('takes no copy where the program only reads it', () => {
    const { result } = bothTake(`"use typeshade";
declare const B: storage<array<vec3, 4>, "read">;
export function f(i: u32): f32 { const c = B.slice(); return c[i].y; }
`);
    const glsl = emitGlslModule(result.module, 'fragment');
    expect(glsl).not.toContain('B_copy');
    expect(glsl).not.toContain('vec3[4]');
  });

  it('copies the elements of a vector array in one loop', () => {
    const { result } = bothTake(`"use typeshade";
declare const B: storage<array<vec3, 40>, "read">;
export function f(i: u32): f32 { let c = B.slice(); c[1].x = 2.0; return c[i].y; }
`);
    const glsl = emitGlslModule(result.module, 'fragment');
    expect(glsl.match(/_sfetch\(B, /g)).toHaveLength(3);
    expect(glsl).not.toMatch(/\bB\[|= B;/);
  });

  it('leaves the WGSL copy as it was', () => {
    const { result } = bothTake(`"use typeshade";
declare const B: storage<array<f32, 4>, "read">;
export function f(i: u32): f32 { let c = B.slice(); c[1] = 2.0; return c[i]; }
`);
    expect(result.wgsl).toContain('var c: array<f32, 4> = B;');
  });
});
