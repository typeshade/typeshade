import { ScriptTarget } from 'typescript/ast';
import { ModuleKind } from 'typescript/sync';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../../testing/both-halves.js';
import { glslEs300Backend } from '../../../core/backends/glsl.js';
import { wgslBackend } from '../../../core/backends/wgsl.js';
import { emitModuleLowered } from '../../../core/emit.js';
import type { ModuleDecl } from '../../../core/ir/index.js';
import { compileModule } from '../../../core/oracle.js';
import { withSharedApi } from '../program/session.js';

const ARGS: readonly (readonly [number, number])[] = [
  [3, -1.5],
  [1, 2],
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
  return ARGS.map((a) => cpu.fns['t']!(...a));
};

describe('a call that writes a module variable which a parameter hides (Rule 7.9)', () => {
  it('runs after the call before it that reads the variable', () => {
    const source = `"use typeshade";
let B: f32 = 5;
function w(): f32 { B = B + 1; return 2; }
function d(): f32 { return B; }
function g(B: f32): f32 { return d() + w() * 100 + d() * 1000 + B; }
export function t(x: f32, y: f32): f32 { B = 5; return g(x); }`;
    const { result } = bothTake(source);
    const expected = typescriptValues(source);
    expect(oracleValues(result.module)).toEqual(expected);
    for (const backend of [wgslBackend, glslEs300Backend])
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const { lowered } = emitModuleLowered(result.module, backend, undefined, level);
        expect(oracleValues(lowered)).toEqual(expected);
      }
  });
});
