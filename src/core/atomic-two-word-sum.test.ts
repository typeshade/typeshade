import { describe, expect, it } from 'bun:test';
import { bothTake } from '../testing/both-halves.js';
import type { CpuValue } from './cpu-runtime.js';
import { dispatchCompute } from './debug/dispatch.js';
import { dispatchPhased } from './debug/phased.js';
import {
  TWO_WORD_ORDERS,
  TWO_WORD_PROGRAMS,
  TWO_WORD_SOURCE,
  twoWords,
} from './testing/compute-programs/two-word-sum.js';
import { runGlModel } from './testing/gl-model.js';

type Memory = Record<string, CpuValue>;

describe('a 64-bit sum in two atomic<u32> words, by the value that atomicAdd returns (#138)', () => {
  const { module } = bothTake(TWO_WORD_SOURCE).result;
  const engines: Record<string, (workgroups: number, memory: Memory) => void> = {
    'the lockstep oracle': (n, memory) =>
      void dispatchCompute(module, 'main', n, memory, { order: 'lockstep' }),
    'the phased oracle': (n, memory) => void dispatchPhased(module, 'main', n, memory),
    'the model of the WebGL2 executor': (n, memory) => void runGlModel(module, 'main', n, memory),
  };
  const programs = Object.values(TWO_WORD_PROGRAMS);
  const orders = Object.entries(TWO_WORD_ORDERS);
  const run = (engine: string, at: number): Memory => {
    const { workgroups, bindings } = programs[at]!;
    const memory = bindings();
    engines[engine]!(workgroups, memory);
    return memory;
  };

  for (const engine of Object.keys(engines))
    it.each(orders.map(([order], at) => [order, at] as const))(
      `${engine} leaves the exact sum, contributions %s`,
      (_order, at) => {
        expect(run(engine, at)['words']).toEqual([...twoWords(orders[at]![1])]);
      },
    );

  it('the order changes the old values and not the words', () => {
    const [written, permuted] = [0, 1].map((at) => run('the phased oracle', at));
    expect(permuted!['before']).not.toEqual(written!['before']);
    expect(permuted!['words']).toEqual(written!['words']!);
  });

  it('the old values of the WebGL2 model are those of the phased oracle', () => {
    for (const at of programs.keys())
      expect(run('the model of the WebGL2 executor', at)['before']).toEqual(
        run('the phased oracle', at)['before']!,
      );
  });

  it('the contributions carry between the words, with both signs', () => {
    const [mixed, , negative] = Object.values(TWO_WORD_ORDERS);
    expect(mixed!.some((c) => c < 0) && mixed!.some((c) => c > 0)).toBe(true);
    const lowWordAlone = (cs: readonly number[]) => cs.reduce((n, c) => (n + c) >>> 0, 0);
    expect(twoWords(mixed!)).not.toEqual([lowWordAlone(mixed!), 0]);
    expect(twoWords(negative!)[1]).toBeGreaterThan(2 ** 31);
  });
});
