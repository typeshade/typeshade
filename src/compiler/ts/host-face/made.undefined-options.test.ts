import { describe, expect, it } from 'vitest';
import { bothTake } from '../../../testing/both-halves.js';
import { proveKernels } from '../../../core/passes/parallel-loop.js';
import { lowerKernelFor } from './made.js';

const SOURCE = `"use typeshade";
export function k(out: array<f32>, filter: array<f32>) {
  for (let i: u32 = 0; i < out.length; i++) { filter[i] = out[i] * 2.; }
}
`;

describe('lowerKernelFor reads an undefined option as an absent one', () => {
  const { module } = bothTake(SOURCE, { fileName: 'm.shade.ts' }).result;
  const f = module.funcs.find((g) => g.name === 'k')!;
  const proof = proveKernels(module).find((p) => p.fn === 'k')!;
  const outcome = (options?: Parameters<typeof lowerKernelFor>[3]): unknown => {
    const plan = lowerKernelFor(f, module, proof, options);
    return 'noGpu' in plan
      ? plan
      : { module: plan.module, bindingNames: [...plan.bindingNames], loops: plan.loops };
  };
  const bare = outcome();

  it('held, exactTotal and reservedNames set to undefined give the plan of no options', () => {
    expect(outcome({ held: undefined, exactTotal: undefined, reservedNames: undefined })).toEqual(
      bare,
    );
  });

  it('keeps an option that is set when the merge adds exactTotal', () => {
    expect(outcome({ held: true, exactTotal: undefined })).toEqual(outcome({ held: true }));
  });
});
