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
import { run as arrayLength } from './array-length/host.js';
import { run as atomicHistogram } from './atomic-histogram/host.js';
import { run as computeReductionTwin } from './compute-reduction-twin/host.js';
import { run as gpuConsole } from './gpu-console/host.js';
import { run as loopOnCpu } from './loop-on-cpu/host.js';
import { run as loopStructArray } from './loop-struct-array/host.js';
import { run as particleStep } from './particle-step/host.js';
import { run as workgroupScratch } from './workgroup-scratch/host.js';
import { run as computeSync } from './compute-sync/host.js';
import { run as workgroupOverride } from './workgroup-override/host.js';
import { run as workgroupReduce } from './workgroup-reduce/host.js';
import { run as workgroupTile2d } from './workgroup-tile-2d/host.js';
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
  'array-length': async (surface) => ({
    dst: [
      ...(await arrayLength(...argsOf<typeof arrayLength>('array-length', surface.canvas(1, 1)))),
    ],
  }),
  'atomic-histogram': async (surface) => {
    const { bins, count, maxBin, firstValue } = await atomicHistogram(
      ...argsOf<typeof atomicHistogram>('atomic-histogram', surface.canvas(1, 1)),
    );
    return {
      bins: [...bins],
      count: [count],
      maxBin: [maxBin],
      firstValue: [...firstValue],
    };
  },
  'compute-reduction-twin': async (surface) => ({
    output: [
      ...(await computeReductionTwin(
        ...argsOf<typeof computeReductionTwin>('compute-reduction-twin', surface.canvas(1, 1)),
      )),
    ],
  }),
  'gpu-console': async (surface) => ({
    out: [...(await gpuConsole(...argsOf<typeof gpuConsole>('gpu-console', surface.canvas(1, 1))))],
  }),
  'loop-on-cpu': async (surface) => {
    const { halved, first, nearest, prefix, counted, logged } = await loopOnCpu(
      ...argsOf<typeof loopOnCpu>('loop-on-cpu', surface.canvas(1, 1)),
    );
    return {
      halved: [...halved],
      first: [first],
      nearest: [nearest],
      prefix: [...prefix],
      counted: [...counted],
      logged: [...logged],
    };
  },
  'loop-struct-array': async (surface) => {
    const { pos, vel } = await loopStructArray(
      ...argsOf<typeof loopStructArray>('loop-struct-array', surface.canvas(1, 1)),
    );
    return { pos: pos.flat(), vel: vel.flat() };
  },
  'particle-step': async (surface) => {
    const { pos, vel, age } = await particleStep(
      ...argsOf<typeof particleStep>('particle-step', surface.canvas(1, 1)),
    );
    return { pos: pos.flat(), vel: vel.flat(), age };
  },
  'workgroup-scratch': async (surface) => {
    const { dst, counts } = await workgroupScratch(
      ...argsOf<typeof workgroupScratch>('workgroup-scratch', surface.canvas(1, 1)),
    );
    return { dst: [...dst], counts: [...counts] };
  },
  'compute-sync': async (surface) => {
    const { claimed, out } = await computeSync(
      ...argsOf<typeof computeSync>('compute-sync', surface.canvas(1, 1)),
    );
    return { claimed: [claimed], out: [...out] };
  },
  'workgroup-override': async (surface) => {
    const { dst } = await workgroupOverride(
      ...argsOf<typeof workgroupOverride>('workgroup-override', surface.canvas(1, 1)),
    );
    return { dst: [...dst] };
  },
  'workgroup-reduce': async (surface) => {
    const { sums } = await workgroupReduce(
      ...argsOf<typeof workgroupReduce>('workgroup-reduce', surface.canvas(1, 1)),
    );
    return { sums: [...sums] };
  },
  'workgroup-tile-2d': async (surface) => {
    const { dst } = await workgroupTile2d(
      ...argsOf<typeof workgroupTile2d>('workgroup-tile-2d', surface.canvas(1, 1)),
    );
    return { dst: [...dst] };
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
