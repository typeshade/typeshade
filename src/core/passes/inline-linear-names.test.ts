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
  new Function('exports', js)(exports);
  return ARGS.map((a) => exports['t']!(...a));
}

const oracleValues = (m: ModuleDecl): unknown[] => {
  const cpu = compileModule(m, { precision: 'f32' });
  return ARGS.map((a) => cpu.fns['t']!(...a));
};

const program = (helper: string): string => `"use typeshade";
${helper}
export function t(x: f32, y: f32): f32 {
  return h(x) + h(y);
}
`;

const CASES: readonly (readonly [string, string])[] = [
  ['a0', 'function h(a: f32): f32 { let a0 = a * 2.0; return a0 + a; }'],
  ['_a0', 'function h(a: f32): f32 { let _a0 = a * 2.0; return _a0 + a; }'],
  [
    'a0, _a0 and a0_1 together',
    `function h(a: f32): f32 {
  let a0 = a * 2.0; let _a0 = a * 3.0; let a0_1 = a * 4.0;
  a0 = a0 + 1.0; _a0 = _a0 + a0 * 10.0; a0_1 = a0_1 + _a0 * 100.0;
  return a0 + _a0 + a0_1;
}`,
  ],
  ['ret', 'function h(a: f32): f32 { let ret = a * 2.0; ret = ret + 1.0; return ret + a; }'],
  ['_ret', 'function h(a: f32): f32 { let _ret = a * 2.0; _ret = _ret + 1.0; return _ret + a; }'],
  [
    'a1 of a helper with two parameters',
    `function g(a: f32, b: f32): f32 { let a1 = a * 2.0; let a2 = b * 3.0; return a1 * b + a2 + a; }
function h(v: f32): f32 { return g(v, v + 1.0); }`,
  ],
  [
    'a0 and ret in a helper that calls another such helper',
    `function g(a: f32): f32 { let a0 = a * 2.0; let ret = a0 + 1.0; return ret * a; }
function h(a: f32): f32 { let a0 = g(a) + 1.0; let ret = g(a0) + a; return ret + a0; }`,
  ],
  [
    'a0 declared in a branch and in a loop',
    `function h(a: f32): f32 {
  let ret = a;
  if (a > 1.5) { let a0 = a * 2.0; ret = ret + a0; }
  for (let i = 0; i < 3; i++) { let a0_1 = ret * 0.5; ret = ret + a0_1; }
  return ret;
}`,
  ],
  [
    '_a beside a',
    'function h(v: f32): f32 { let _a = v * 2.0; let a = v * 3.0; _a = _a + 1.0; return _a + a * 10.0; }',
  ],
];

const inlined = (run: (plugins: EmitPlugin[]) => string): { code: string; module: ModuleDecl } => {
  let seen: ModuleDecl | undefined;
  const code = run([inline(), { name: 'capture', transformIR: (m) => (seen = m) }]);
  return { code, module: seen! };
};

describe('inline() names a lifted local apart from its own temporaries (issue 2381)', () => {
  for (const [label, helper] of CASES) {
    const source = program(helper);
    const expected = typescriptValues(source).map(Math.fround);

    it(`keeps the value and drops the helper at every level: ${label}`, () => {
      const { result } = bothTake(source);
      expect(oracleValues(result.module)).toEqual(expected);
      for (const level of ['O0', 'O1', 'O2'] as const) {
        const wgsl = inlined(
          (plugins) => emitModuleLowered(result.module, wgslBackend, { plugins }, level).code,
        );
        expect(oracleValues(wgsl.module)).toEqual(expected);
        expect(wgsl.module.funcs.map((f) => f.name)).toEqual(['t']);
      }
    });

    it(`spells names that GLSL ES 3.00 takes: ${label}`, () => {
      const { result } = bothTake(source);
      const glsl = inlined((plugins) => emitGlslModule(result.module, 'fragment', { plugins }));
      expect(oracleValues(glsl.module)).toEqual(expected);
      expect(glsl.code).not.toMatch(/\bh\(/);
      expect(glsl.code).not.toContain('__');
    });
  }

  it('leaves a local that meets no temporary its plain name', () => {
    const { result } = bothTake(
      program('function h(a: f32): f32 { let k = a * 2.0; k = k + 1.0; return k * a; }'),
    );
    const { code } = inlined((plugins) => emitGlslModule(result.module, 'fragment', { plugins }));
    expect(code).toMatch(/float _inl0_k = /);
  });
});
