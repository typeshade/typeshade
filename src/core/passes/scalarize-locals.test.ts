import { describe, expect, it } from 'bun:test';
import ts from 'typescript';
import { bothTake } from '../../testing/both-halves.js';
import type { ModuleDecl, Stmt } from '../ir/index.js';
import { eachStmtExpr } from '../ir/visit.js';
import { compileModule } from '../oracle.js';
import { lowerWgsl } from '../backends/wgsl.js';
import type { OptLevel } from './opt/optimize.js';
import { restructureCalls } from './restructure-calls.js';

const INPUT = Array.from({ length: 8 }, (_, i) => i / 2 - 1);

const helpers = (loopBody: string, extra = ''): string => `
${extra}
function produce(base: u32): array<f32, 4> {
  let p: array<f32, 4> = fill<f32, 4>(0.);
  for (let i: u32 = 0; i < 4; i++) { ${loopBody} }
  return p;
}
function consume(p: array<f32, 4>, x: f32): f32 {
  let a = 0.;
  if (x > 1.) { a = p[0] * x; } else { a = p[3] - x; }
  a = a + a + x + p[0] + p[3];
  a = a + p[0] - x - a * 3. + p[3] * 2.;
  a = a + x + p[3] - a * 5. + p[0] * 4.;
  return a + p[3];
}
export function run(base: u32, x: f32): f32 { return consume(produce(base), x); }
`;

const program = (loopBody: string, extra = ''): string => `"use typeshade";
declare const input: storage<array<f32>>;
declare const output: storage<array<f32>, "read_write">;
${helpers(loopBody, extra)}
@compute([1]) export function main(): void {
  output[0] = run(0, output[1]);
  output[2] = run(4, output[3]);
}`;

const typescriptValue = (loopBody: string, extra: string, base: number, x: number): number => {
  const { outputText } = ts.transpileModule(helpers(loopBody, extra).replace('export ', ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  });
  const run = new Function(
    'input',
    'fill',
    'f32',
    `${outputText.replace(/fill\(0\.\)/g, 'fill(4)')}; return run;`,
  )(INPUT, (n: number) => Array<number>(n).fill(0), Math.fround) as (
    b: number,
    v: number,
  ) => number;
  return run(base, x);
};

const statementsOf = (m: ModuleDecl, name: RegExp, counts: (s: Stmt) => boolean): number => {
  let found = 0;
  const visit = (s: Stmt): void => {
    if (counts(s)) found++;
    eachStmtExpr(s, () => {}, visit);
  };
  for (const f of m.funcs) if (name.test(f.name)) f.body.forEach(visit);
  return found;
};

const loopsOf = (m: ModuleDecl, name: RegExp): number =>
  statementsOf(m, name, (s) => s.s === 'for');

const arrayLocalsOf = (m: ModuleDecl, name: RegExp): number =>
  statementsOf(m, name, (s) => s.s === 'var' && s.type.kind === 'array');

const runWithLoadCount = (m: ModuleDecl, base: number, x: number): [unknown, number] => {
  let loads = 0;
  const cpu = compileModule(m, { precision: 'f32' });
  cpu.setBinding(
    'input',
    new Proxy([...INPUT], {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) loads++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    }),
  );
  const value: unknown = cpu.fns['run']!(base, x);
  return [value, loads];
};

const LEVELS: readonly OptLevel[] = ['O0', 'O1', 'O2'];

const BODIES: readonly (readonly [string, string, string])[] = [
  ['one local', 'const k = input[base + i]; p[i] = k * k + k;', ''],
  ['a local that the body writes', 'let k = input[base + i]; k = k * 2.; p[i] = k + 1.;', ''],
  [
    'a local in a branch',
    'if (i > 1) { const k = input[base + i]; p[i] = k * 3.; } else { p[i] = input[base + i]; }',
    '',
  ],
  [
    'an inner loop with its own counter and local',
    'let s = 0.; for (let j: u32 = 0; j < 2; j++) { const k = input[base + i]; s += k * f32(j); } p[i] = s;',
    '',
  ],
  [
    'a function that has the name of a copy',
    'const k = input[base + i]; p[i] = _u0_flow3_local(k);',
    'function _u0_flow3_local(v: f32): f32 { return v * v; }',
  ],
];

describe('a producer loop with a local of its own is expanded (issue 2218)', () => {
  it.each(BODIES)('%s: no array is left in the fused helper', (_label, body, extra) => {
    const { result } = bothTake(program(body, extra));
    expect(arrayLocalsOf(result.module, /^produce$/)).toBe(1);
    const out = restructureCalls(result.module);
    expect(out.funcs.some((f) => f.name.endsWith('_fused'))).toBe(true);
    expect(arrayLocalsOf(out, /_fused$/)).toBe(0);
  });

  it('loads the two elements that the consumer reads, and not the four', () => {
    const { result } = bothTake(program('const k = input[base + i]; p[i] = k * k + k;'));
    const [before, loadsBefore] = runWithLoadCount(result.module, 0, 3);
    const [after, loadsAfter] = runWithLoadCount(restructureCalls(result.module), 0, 3);
    expect(after).toBe(before);
    expect([loadsBefore, loadsAfter]).toEqual([4, 2]);
  });

  it.each(BODIES)('%s: O0, O1 and O2 give the value of TypeScript', (_label, body, extra) => {
    const { result } = bothTake(program(body, extra));
    for (const base of [0, 4])
      for (const x of [-2, 0.5, 3]) {
        const expected = typescriptValue(body, extra, base, x);
        for (const level of LEVELS)
          expect(runWithLoadCount(lowerWgsl(result.module, level), base, x)[0]).toBe(expected);
      }
    expect(loopsOf(lowerWgsl(result.module, 'O2'), /_fused$/)).toBe(0);
  });

  it('keeps a loop whose copies pass the node budget', () => {
    const work = Array.from({ length: 20 }, (_, n) => `k = k * k + ${n}.;`).join(' ');
    const { result } = bothTake(program(`let k = input[base + i]; ${work} p[i] = k;`));
    expect(loopsOf(restructureCalls(result.module), /_fused$/)).toBe(1);
  });
});
