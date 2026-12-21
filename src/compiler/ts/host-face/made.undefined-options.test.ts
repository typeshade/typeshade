import { describe, expect, it } from 'bun:test';
import { emitModule } from '../../../core/backends/wgsl.js';
import { proveKernels } from '../../../core/passes/parallel-loop.js';
import { bothTake } from '../../../testing/both-halves.js';
import { lowerKernelFor } from './made.js';

const SOURCE = `"use typeshade";
export function k(xs: array<u32>, out: array<u32>) {
  for (let i: u32 = 0; i < xs.length; i++) { if (xs[i] > 1) { out.push(xs[i]); } }
}
`;

type Options = Parameters<typeof lowerKernelFor>[3];

const RESULT = `"use typeshade";
export function k(xs: array<f32>, out: array<f32>): u32 {
  for (let i: u32 = 0; i < xs.length; i++) { out.push(xs[i]); }
  const n = out.length;
  return n;
}
`;

function outcomeOf(source: string): (options?: Options) => unknown {
  const { module } = bothTake(source, { fileName: 'm.shade.ts' }).result;
  const f = module.funcs.find((g) => g.name === 'k')!;
  const proof = proveKernels(module).find((p) => p.fn === 'k')!;
  return (options) => {
    const plan = lowerKernelFor(f, module, proof, options);
    if ('noGpu' in plan) return plan;
    return {
      wgsl: emitModule(plan.module),
      bindingNames: [...plan.bindingNames],
      words: plan.words,
      tail: plan.ranges.find((r) => r.name === plan.tail)?.params.map((x) => x.name),
    };
  };
}

describe('lowerKernelFor reads an undefined option as an absent one', () => {
  const outcome = outcomeOf(SOURCE);
  const bare = outcome();

  it('held changes the plan when it is true, and reads as absent when it is undefined', () => {
    expect(outcome({ held: true })).not.toEqual(bare);
    expect(outcome({ held: undefined })).toEqual(bare);
  });

  it('exactTotal changes the plan when it is true, and reads as absent when it is undefined', () => {
    expect(outcome({ exactTotal: true })).not.toEqual(bare);
    expect(outcome({ exactTotal: undefined })).toEqual(bare);
  });

  it('reservedNames changes the plan when it names a folded name, and reads as absent when it is undefined', () => {
    const result = outcomeOf(RESULT);
    expect(result({ reservedNames: new Set(['_t0_push_out']) })).not.toEqual(result());
    expect(result({ reservedNames: undefined })).toEqual(result());
  });

  it('a merge that sets one option keeps the others undefined as absent', () => {
    expect(outcome({ held: true, exactTotal: undefined, reservedNames: undefined })).toEqual(
      outcome({ held: true }),
    );
  });
});
