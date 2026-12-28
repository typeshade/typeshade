import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { emitGlslModule } from '../backends/glsl.js';
import { wgslBackend } from '../backends/wgsl.js';
import { emitModuleLowered, type EmitPlugin } from '../emit.js';
import type { ModuleDecl } from '../ir/index.js';
import { compileModule } from '../oracle.js';
import { inline } from '../../emit-prod.js';
import { withSharedApi } from '../../compiler/ts/program/session.js';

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
  return ARGS.map((a) => exports['t']!(...a));
}

const oracleValues = (m: ModuleDecl): unknown[] => {
  const cpu = compileModule(m, { precision: 'f32' });
  return ARGS.map((a) => cpu.fns['t']!(...a));
};

const CASES: readonly (readonly [string, string])[] = [
  [
    'a closure that reads a module variable, called where a parameter has its name',
    `"use typeshade";
let G: f32 = 5;
function ap(f: (v: f32) => f32, G: f32): f32 { let k = G; k = k + f(k) + f(2); return k; }
export function t(x: f32, y: f32): f32 { G = 5; return ap((v) => v * G, x) + y; }`,
  ],
  [
    'a closure of two statements',
    `"use typeshade";
let G: f32 = 5;
function ap(f: (v: f32) => f32, G: f32): f32 { let k = G; k = k + f(k) + f(2); return k; }
export function t(x: f32, y: f32): f32 { G = 5; return ap((v) => { let r = v * G; r = r + 1; return r; }, x) + y; }`,
  ],
  [
    'a function that reads the variable, called where a parameter has its name',
    `"use typeshade";
let G: f32 = 5;
function h(v: f32): f32 { let r = v * G; r = r + 1; return r; }
function g(G: f32, w: f32): f32 { let k = h(w) + G * 100; k = k + h(G); return k; }
export function t(x: f32, y: f32): f32 { G = 5; return g(x, y) + g(y, x); }`,
  ],
  [
    'a function that writes the variable',
    `"use typeshade";
let G: f32 = 5;
function h(v: f32): f32 { G = G + v; return G; }
function g(G: f32): f32 { const k = h(G); return k + G * 100; }
export function t(x: f32, y: f32): f32 { G = 5; const r = g(x); return r + G * 1000 + y; }`,
  ],
  [
    'a caller with an early return',
    `"use typeshade";
let G: f32 = 5;
function ap(f: (v: f32) => f32, G: f32): f32 { for (let i = 0; i < 40; i++) { if (G > f32(i)) { return f(G) + 1; } } return f(2); }
export function t(x: f32, y: f32): f32 { G = 5; return ap((v) => v * G, x) + ap((v) => v - G, y); }`,
  ],
  [
    'a closure that reads a module constant',
    `"use typeshade";
const K: f32 = 7;
function ap(f: (v: f32) => f32, K: f32): f32 { let k = K; k = k + f(k) + f(2); return k; }
export function t(x: f32, y: f32): f32 { return ap((v) => v * K, x) + y; }`,
  ],
];

const captured = (run: (plugins: EmitPlugin[]) => string): ModuleDecl => {
  let seen: ModuleDecl | undefined;
  run([inline(), { name: 'capture', transformIR: (m) => (seen = m) }]);
  return seen!;
};

describe('inline() keeps a helper whose free name a caller hides (issue 2585)', () => {
  for (const [label, source] of CASES) {
    it(`keeps the TypeScript value at every level: ${label}`, () => {
      const { result } = bothTake(source);
      const expected = typescriptValues(source).map(Math.fround);
      expect(oracleValues(result.module)).toEqual(expected);
      for (const level of ['O0', 'O1', 'O2'] as const)
        expect(
          oracleValues(
            captured(
              (plugins) => emitModuleLowered(result.module, wgslBackend, { plugins }, level).code,
            ),
          ),
        ).toEqual(expected);
      expect(
        oracleValues(captured((plugins) => emitGlslModule(result.module, 'fragment', { plugins }))),
      ).toEqual(expected);
    });
  }

  it('lifts the helper where no caller has the name', () => {
    const { result } = bothTake(`"use typeshade";
let G: f32 = 5;
function h(v: f32): f32 { let r = v * G; r = r + 1; return r; }
export function t(x: f32, y: f32): f32 { G = 5; return h(x) + h(y); }`);
    const { code } = emitModuleLowered(result.module, wgslBackend, { plugins: [inline()] });
    expect(code).not.toContain('fn h');
  });
});
