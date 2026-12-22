// Verifies: Rule 7.5 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { describe, expect, it } from 'bun:test';
import { bothTake } from '../../testing/both-halves.js';
import { compileModule } from '../../core/oracle.js';
import { emitGlslStages } from '../../core/backends/glsl.js';
import { emitModule } from '../../core/backends/wgsl.js';
import type { ModuleDecl, Stmt } from '../../core/ir/index.js';
import { eachStmtExpr } from '../../core/ir/visit.js';
import { optimizeAt, type OptLevel } from '../../core/passes/opt/optimize.js';

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const typeScriptValue = (source: string, x: number): number => {
  const js = ts.transpileModule(source.replaceAll('export ', ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const helpers =
    'const f32 = Math.fround, vec2 = (x, y) => ({ x, y }), i32 = (v) => Math.trunc(v) | 0;\n';
  return new Function(`${helpers}${js}\nreturn t(${String(x)});`)() as number;
};

const valuesAt = (m: ModuleDecl, x: number): number[] =>
  LEVELS.map((level) => {
    const cpu = compileModule(optimizeAt(m, level), { precision: 'f32' });
    return (cpu.fns['t'] as (x: number) => number)(x);
  });

const loopsIn = (m: ModuleDecl): number => {
  let n = 0;
  const walk = (s: Stmt): void => {
    if (s.s === 'for') n++;
    eachStmtExpr(s, () => {}, walk);
  };
  for (const f of m.funcs) for (const s of f.body) walk(s);
  return n;
};

const program = (body: string, before = ''): string =>
  `"use typeshade";\n${before}export function t(x: f32): f32 {\n  ${body}\n}\n`;

const COUNTER_WRITTEN: readonly (readonly [string, string, number])[] = [
  [
    'the program of the issue: a closure steps the counter',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): void => { j += 1; }; h(); s += 1.; }\n  return s + x;',
    ),
    2,
  ],
  [
    'a closure that calls the closure that steps the counter',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const g = (): void => { j += 1; }; const h = (): void => { g(); }; h(); s += 1.; }\n  return s + x;',
    ),
    2,
  ],
  [
    'a closure that steps the counter and returns a value',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): f32 => { j += 1; return 1.; }; s += h(); }\n  return s + x;',
    ),
    2,
  ],
  [
    'a closure that steps the counter in one branch',
    program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): void => { j += 1; }; if (s < 1.) { h(); } s += 1.; }\n  return s + x;',
    ),
    3,
  ],
];

describe('issue 2692: a loop whose counter a call writes keeps its trips (Rule 7.9)', () => {
  for (const [label, source, want] of COUNTER_WRITTEN) {
    it(`gives the TypeScript value at each level: ${label}`, () => {
      const { result } = bothTake(source);
      expect(typeScriptValue(source, 0)).toBe(want);
      expect(valuesAt(result.module, 0)).toEqual([want, want, want]);
      expect(loopsIn(optimizeAt(result.module, 'O2'))).toBe(1);
    });
  }

  it('passes the address of the counter, and never of a literal', () => {
    const entries =
      '@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> { return vec4(f32(i), 0., 0., 1.); }\n' +
      '@fragment export function fs(p: builtin<"position">): vec4 { return vec4(t(p.x)); }\n';
    const { result } = bothTake(COUNTER_WRITTEN[0]![1] + entries);
    const wgsl = emitModule(result.module);
    expect(wgsl).toMatch(/t_h\(&j\)/);
    expect(wgsl).not.toMatch(/&\d/);
    expect(emitGlslStages(result.module).fragment).toMatch(/t_h\(j\)/);
  });

  it('still unrolls a loop of the same shape that nothing writes the counter of', () => {
    const source = program(
      'let s = 0.;\n  for (let j = 0; j < 4; j++) { const h = (): void => { s += f32(j); }; h(); s += 1.; }\n  return s + x;',
    );
    const { result } = bothTake(source);
    expect(typeScriptValue(source, 0)).toBe(10);
    expect(valuesAt(result.module, 0)).toEqual([10, 10, 10]);
    expect(loopsIn(optimizeAt(result.module, 'O2'))).toBe(0);
  });
});

describe('a field of a built vector is read as it was before a call wrote its source (Rule 7.9)', () => {
  const CASES: readonly (readonly [string, string])[] = [
    [
      'a closure writes the local',
      program(
        'let a = x + 1.;\n  const h = (): void => { a += 10.; };\n  const c = vec2(a, 0.);\n  h();\n  return c.x + a;',
      ),
    ],
    [
      'a function writes the module variable through a further call',
      program(
        'const c = vec2(g, 0.);\n  bump();\n  return c.x + x;',
        'let g: f32 = 1.;\nfunction add(): void { g += 10.; }\nfunction bump(): void { add(); }\n',
      ),
    ],
  ];
  for (const [label, source] of CASES)
    it(label, () => {
      const want = typeScriptValue(source, 0);
      expect(valuesAt(bothTake(source).result.module, 0)).toEqual([want, want, want]);
    });
});
