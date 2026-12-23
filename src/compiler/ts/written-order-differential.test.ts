import { describe, expect, it } from 'bun:test';
import { compileModule } from '../../core/oracle.js';
import { optimizeAt } from '../../core/passes/opt/optimize.js';
import { NO_LIBRARY_WARNING, bothTake } from '../../testing/both-halves.js';
import { load } from '../../testing/growing-load.js';
import { typescriptModule } from '../../testing/typescript-value.js';
import { compile } from './compile.js';
import { programsThatKeepAName } from './written-order-differential/names.js';
import { FORMS, orderedKernels, orderedPrograms } from './written-order-differential/programs.js';

// Verifies: Rule 7.9, Rule 8.25

const PROGRAMS = 14;
const IN_BOTH_HALVES = 2;
const KERNELS = 12;

const shims = (): Record<string, unknown> => {
  const n = { count: 0 };
  return {
    n,
    abs: Math.abs,
    fract: (x: number) => x - Math.floor(x),
    atomicLoad: (at: typeof n) => at.count,
    atomicAdd: (at: typeof n, by: number) => {
      at.count += by;
      return at.count - by;
    },
  };
};

const near = (got: number, want: number): boolean =>
  Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want));

describe('an expression that calls and writes in every place runs left to right', () => {
  for (const form of Object.keys(FORMS))
    it(`in ${form}`, () => {
      const wrong: string[] = [];
      for (const [i, source] of orderedPrograms(form, PROGRAMS).entries()) {
        const result =
          i < IN_BOTH_HALVES
            ? bothTake(source, { allowedWarnings: [NO_LIBRARY_WARNING] }).result
            : compile(source);
        const want = typescriptModule(source, shims())['f']!() as number;
        for (const level of ['O0', 'O2'] as const) {
          const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
          cpu.setBinding('n', 0);
          const got = cpu.fns['f']!() as number;
          if (!near(got, want))
            wrong.push(`${level} gives ${String(got)}, not ${String(want)}:\n${source}`);
        }
      }
      expect(wrong).toEqual([]);
    });

  it('in a kernel that writes the array it reads', async () => {
    const source = orderedKernels(KERNELS);
    const js = typescriptModule(source, shims());
    const loaded = await load(source);
    try {
      for (let i = 0; i < KERNELS; i++) {
        const arrays = (): Float32Array[] => [Float32Array.of(1, 2, 3), new Float32Array(3)];
        const [want, got] = [arrays(), arrays()];
        js[`k${i}`]!(...want);
        await loaded.call[`k${i}`]!(...got);
        got.forEach((g, j) => g.forEach((x, at) => expect(near(x, want[j]![at]!)).toBe(true)));
      }
    } finally {
      loaded.dispose();
    }
  });
});

describe('a name kept over a call that reaches its object through another call', () => {
  it('reads the object that TypeScript reads, or is refused', () => {
    const wrong: string[] = [];
    let taken = 0;
    for (const { name, source } of programsThatKeepAName) {
      const result = compile(source);
      if (result.diagnostics.some((d) => d.category === 'error')) continue;
      taken += 1;
      const want = typescriptModule(source)['f']!() as number;
      for (const level of ['O0', 'O2'] as const) {
        const cpu = compileModule(optimizeAt(result.module, level), { precision: 'f32' });
        const got = cpu.fns['f']!() as number;
        if (!near(got, want)) wrong.push(`${name}: ${level} gives ${got}, not ${want}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(taken).toBeGreaterThan(programsThatKeepAName.length / 4);
  });
});
