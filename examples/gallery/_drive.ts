// ═══ The gallery's driver (change 0145, amendment A2, M4.7) ═══
//
// Calls the `run()` of each gallery example that has a `host.ts`, with the arguments `run-calls.ts`
// names, and gives back what it returned as numbers, for the registry driver (`_driver.ts`) and
// `examples/gallery-hosts.test.ts` to hold to what each example owes. It is a check's harness, not
// an example: a reader copies the `host.ts` files, not this one.

import { run as kernelPush } from './kernel-push/host.js';
import { run as kernelSetUnique } from './kernel-set-unique/host.js';
import { run as kernelArrayMethods } from './kernel-array-methods/host.js';
import { run as loopKernel } from './loop-kernel/host.js';
import { run as loopReduction } from './loop-reduction/host.js';
import { argsOf } from '../run-calls.js';
import type { Drive, Outputs, Surface } from '../_compare.js';

export { configure } from 'typeshade/runtime';

const RUNS: Readonly<Record<string, (surface: Surface) => Promise<Outputs>>> = {
  'kernel-push': async (surface) => ({
    indices: [
      ...(await kernelPush(...argsOf<typeof kernelPush>('kernel-push', surface.canvas(1, 1)))),
    ],
  }),
  'kernel-set-unique': async (surface) => {
    const { seen, count, last, found } = await kernelSetUnique(
      ...argsOf<typeof kernelSetUnique>('kernel-set-unique', surface.canvas(1, 1)),
    );
    return {
      seen,
      count: [count],
      keys: last.map(([key]) => key),
      values: last.map(([, value]) => value),
      found: [...found],
    };
  },
  'kernel-array-methods': async (surface) => {
    const { normalized, first } = await kernelArrayMethods(
      ...argsOf<typeof kernelArrayMethods>('kernel-array-methods', surface.canvas(1, 1)),
    );
    return { normalized: [...normalized], first: [first] };
  },
  'loop-kernel': async (surface) => ({
    image: [
      ...(await loopKernel(...argsOf<typeof loopKernel>('loop-kernel', surface.canvas(1, 1)))),
    ],
  }),
  'loop-reduction': async (surface) => {
    const { total, mean, variance, bins } = await loopReduction(
      ...argsOf<typeof loopReduction>('loop-reduction', surface.canvas(1, 1)),
    );
    return { total: [total], mean: [mean], variance: [variance], bins: [...bins] };
  },
};

/** Run each gallery example of `ids` in turn; a run that throws gives its error as a string. */
export const drive: Drive = async (surface, ids) => {
  const out: Record<string, Outputs | string> = {};
  for (const id of ids) {
    const run = RUNS[id];
    if (run === undefined) {
      out[id] = `no gallery example with a host is named ${id}`;
      continue;
    }
    try {
      out[id] = await run(surface);
    } catch (e) {
      out[id] = String(e);
    }
  }
  return out;
};
