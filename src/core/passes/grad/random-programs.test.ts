import { describe, expect, it } from 'bun:test';
import { compile } from '../../../compiler/ts/compile.js';
import type { ModuleDecl } from '../../ir/nodes.js';
import { compileModule } from '../../oracle.js';
import { randomGradProgram } from '../../testing/random-grad-programs.js';
import { grad } from '../grad.js';

const MODES = ['forward', 'reverse'] as const;
const POINTS = [
  [1.3, 2],
  [0.4, -1.1],
] as const;
const PROGRAMS = 100;
const MOST_VALUE = 1e6;

type Run = (...args: number[]) => unknown;
const run = (m: ModuleDecl, name: string, ...args: number[]): unknown =>
  (compileModule(m).fns[name] as Run)(...args);

function slope(m: ModuleDecl, x: number, k: number, h: number): number {
  return ((run(m, 'f', x + h, k) as number) - (run(m, 'f', x - h, k) as number)) / (2 * h);
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 2e-3 * Math.max(1, Math.abs(b));

function answer(m: ModuleDecl, mode: (typeof MODES)[number]): string {
  let made: ReturnType<typeof grad>;
  try {
    made = grad(m, 'f', 'x', { mode });
  } catch (e) {
    if (!(e as Error).message.startsWith('typeshade [SD0118]')) throw e;
    return 'refused';
  }
  let read = 0;
  for (const [x, k] of POINTS) {
    if (Math.abs(run(m, 'f', x, k) as number) > MOST_VALUE) continue;
    const want = slope(m, x, k, 1e-5);
    if (!Number.isFinite(want) || !near(want, slope(m, x, k, 1e-4))) continue;
    read++;
    const got = run(made.module, made.name, ...(mode === 'forward' ? [x, k] : [x, k, 1]));
    const d = (mode === 'forward' ? got : (got as { x: number }).x) as number;
    if (!near(d, want)) return `gives ${d} for ${want}`;
  }
  return read === 0 ? 'skipped' : 'right';
}

describe('grad of random programs: right, or refused with SD0118', () => {
  const programs = Array.from({ length: PROGRAMS }, (_, seed) => randomGradProgram(seed));
  const modules = programs.map((source) => {
    const { module, diagnostics } = compile(source);
    expect(diagnostics, source).toEqual([]);
    return module!;
  });

  it.each(MODES)('%s mode', (mode) => {
    const answers = modules.map((m) => answer(m, mode));
    const wrong = answers.flatMap((a, i) =>
      ['right', 'refused', 'skipped'].includes(a) ? [] : [`${a}\n${programs[i]}`],
    );
    expect(wrong).toEqual([]);
    expect(answers.filter((a) => a === 'right').length).toBeGreaterThan(PROGRAMS / 8);
    expect(answers.filter((a) => a === 'skipped').length).toBeLessThan(PROGRAMS / 20);
    expect(answers.filter((a) => a === 'refused').length).toBeGreaterThan(PROGRAMS / 8);
  });
});
