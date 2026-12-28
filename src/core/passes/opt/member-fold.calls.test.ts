import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { emitGlslModule } from '../../backends/glsl.js';
import { wgslBackend } from '../../backends/wgsl.js';
import { emitModuleLowered, type EmitPlugin } from '../../emit.js';
import type { ModuleDecl } from '../../ir/index.js';
import { compileModule } from '../../oracle.js';
import { withSharedApi } from '../../../compiler/ts/program/session.js';

const ARGS: readonly (readonly [number, number])[] = [
  [1, 2],
  [3, -1.5],
];

function typescriptValues(source: string): number[] {
  const js = withSharedApi((api) =>
    api.transpileModule(source, {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    }),
  ).outputText;
  const exports: Record<string, (x: number, y: number) => number> = {};
  new Function('exports', 'f32', js)(exports, Math.fround);
  return ARGS.map((a) => Math.fround(exports['t']!(...a)));
}

const oracleValues = (m: ModuleDecl): unknown[] => {
  const cpu = compileModule(m, { precision: 'f32' });
  return ARGS.map((a) => (cpu.fns['fs']!([...a]) as number[])[0]);
};

const ENTRY =
  '@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(t(uv.x, uv.y), 0., 0., 1.); }';

const CASES: readonly (readonly [string, string])[] = [
  [
    'a constructed object read after a call that writes its source',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function mk(p: P, v: f32): P { const r = new P(); r.a = p.a * 10 + v; return r; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; const r = mk(q, 5); const z = bump(q); return r.a + z * 100 + y; }
`,
  ],
  [
    'a vector of the fields, read after the call',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function mk(p: P, v: f32): P { const r = new P(); r.a = p.a * 10 + v; return r; }
function pair(p: P, v: f32): vec2 { return vec2(p.a, v); }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; const r = pair(q, y); const z = bump(q); return r.x + z * 100 + r.y; }
`,
  ],
  [
    'a spread copy',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function mk(p: P, v: f32): P { const r = new P(); r.a = p.a * 10 + v; return r; }
export function t(x: f32, y: f32): f32 { const q = new P(); q.a = x; const r: P = { ...q }; const z = bump(q); return r.a + z * 100 + y; }
`,
  ],
  [
    'a neighbour that was right: a module object that a function writes by its name',
    `"use typeshade";
class P { a: f32 = 1; b: f32 = 2; }
function bump(p: P): f32 { p.a = p.a + 1; return p.a; }
function mk(p: P, v: f32): P { const r = new P(); r.a = p.a * 10 + v; return r; }
let A: P;
function w(): f32 { A.a = A.a + 1; return A.a; }
export function t(x: f32, y: f32): f32 { A = new P(); A.a = x; const r = mk(A, 5); const z = w(); return r.a + z * 100 + y; }
`,
  ],
];

describe('memberFold sees a write that a call makes (issue 2627)', () => {
  for (const [label, source] of CASES)
    it(`keeps the TypeScript value in the emit of an entry: ${label}`, () => {
      const { result } = bothTake(`${source}${ENTRY}\n`);
      const expected = typescriptValues(source.replace('vec2(p.a, v)', '({ x: p.a, y: v })'));
      expect(oracleValues(result.module)).toEqual(expected);
      for (const level of ['O0', 'O1', 'O2'] as const)
        expect(
          oracleValues(emitModuleLowered(result.module, wgslBackend, undefined, level).lowered),
        ).toEqual(expected);
      let glsl: ModuleDecl | undefined;
      const capture: EmitPlugin = { name: 'capture', transformIR: (m) => (glsl = m) };
      emitGlslModule(result.module, 'fragment', { plugins: [capture] });
      expect(oracleValues(glsl!)).toEqual(expected);
    });
});
