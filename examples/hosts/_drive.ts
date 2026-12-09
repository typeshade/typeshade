// ═══ The host examples' driver (change 0061) ═══
//
// Calls each host example's `run()` with the inputs `_reference.ts` names, and gives back what it
// read, as numbers, for `compare()` to hold to the reference. The unit suite drives it on the CPU
// tier (`examples/host-examples.test.ts`, a canvas whose only context is `2d`), and
// `bun run gate:journeys` builds it with Vite and drives it in a page with WebGPU
// (`scripts/user-journey.ts`). It is a check's harness, not an example: a reader copies the
// `host.ts` files, not this one.

import { run as draw } from './host-draw/host.js';
import { run as compute, runSpecialized } from './host-compute/host.js';
import { run as kernel } from './host-kernel/host.js';
import { run as residentChain } from './host-resident/host.js';
import { run as helper } from './host-helper/host.js';
import { run as program } from './host-program/host.js';
import { run as fused } from './loop-fuse/host.js';
import { run as stringKeys } from './string-keys-record/host.js';
import { run as collect } from './host-set-unique/host.js';
import { exposure } from './host-kernel/host-kernel.shade.ts';
import { argsOf } from '../run-calls.js';
import { INPUTS, type Drive, type Outputs, type Surface } from './_reference.js';

// The call layer's `configure`, from the same copy of the runtime the hosts import: the gate's page
// sets `configure({ prefer: ['webgpu'] })`, so a kernel or entry call that cannot run on WebGPU
// throws there rather than passing on the CPU tier.
export { configure } from 'typeshade/runtime';

/** The reports of the last host plans, by scope, for a check that holds them to what each
 *  tier fuses (`scripts/user-journey.ts`). */
export const reports: Record<string, unknown> = {};

/** Each host example's run, with its inputs, and what it read back as numbers. */
const RUNS: Readonly<Record<string, (surface: Surface) => Promise<Outputs>>> = {
  'host-draw': async (surface) => {
    const { size, times } = INPUTS.draw;
    const canvas = surface.canvas(size, size);
    for (const frame of times.keys())
      await draw(...argsOf<typeof draw>('host-draw', canvas, frame));
    return { pixels: await surface.pixels(canvas) };
  },
  'string-keys-record': async (surface) => {
    const { pixels, selected } = await stringKeys(
      ...argsOf<typeof stringKeys>('string-keys-record', surface.canvas(1, 1)),
    );
    return { pixels: [...pixels], selected: [selected] };
  },
  'host-compute': async (surface) => {
    const { values: ys } = await compute(
      ...argsOf<typeof compute>('host-compute', surface.canvas(1, 1)),
    );
    const { direct, values, report } = await runSpecialized(INPUTS.compute.n);
    reports['entry-overrides'] = report;
    return { ys: [...ys], direct: [...direct], planned: [...values] };
  },
  'host-kernel': async (surface) => {
    const { pixels, peak } = await kernel(
      ...argsOf<typeof kernel>('host-kernel', surface.canvas(1, 1)),
    );
    return { pixels: [...pixels], peak: [peak] };
  },
  'host-resident': async (surface) => {
    const { values, total } = await residentChain(
      ...argsOf<typeof residentChain>('host-resident', surface.canvas(1, 1)),
    );
    return { values: [...values], total: [total] };
  },
  'host-helper': async (surface) => {
    const canvas = surface.canvas(INPUTS.helper.size, INPUTS.helper.size);
    const height = await helper(...argsOf<typeof helper>('host-helper', canvas));
    return { height: [height], pixels: await surface.pixels(canvas) };
  },
  'loop-fuse': async (surface) => {
    const { chain, split, reduce } = await fused(
      ...argsOf<typeof fused>('loop-fuse', surface.canvas(1, 1)),
    );
    reports['chain'] = chain.report;
    reports['split'] = split.report;
    reports['reduce'] = reduce.report;
    return { chain: [...chain.values], split: [...split.values], reduce: [reduce.sum] };
  },
  'host-set-unique': async (surface) => {
    const { seen, count, last, found, present, channels, names, nameMarks } = await collect(
      ...argsOf<typeof collect>('host-set-unique', surface.canvas(1, 1)),
    );
    return {
      seen: [...seen],
      count: [count],
      keys: [...last.keys()],
      values: [...last.values()],
      found: [...found],
      present: [...present],
      channelSeen: [...channels.seen].map((s) => s.charCodeAt(0)),
      channelKeys: [...channels.last.keys()].map((s) => s.charCodeAt(0)),
      channelValues: [...channels.last.values()],
      channelFound: [...channels.found],
      channelCount: [channels.count],
      nameKeys: [...names.keys()].map((s) => s.charCodeAt(0)),
      nameValues: [...names.values()].map((s) => s.charCodeAt(0)),
      nameMarks: [...nameMarks],
    };
  },
  'host-program': async (surface) => {
    const { image } = await program(
      ...argsOf<typeof program>('host-program', surface.canvas(1, 1)),
    );
    return { pixels: [...image.rgba] };
  },
};

/** Run each host example of `ids` in turn; a run that throws gives its error as a string. */
export const drive: Drive = async (surface, ids) => {
  const out: Record<string, Outputs | string> = {};
  for (const id of ids) {
    const run = RUNS[id];
    if (run === undefined) {
      out[id] = `no host example is named ${id}`;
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

/**
 * A kernel call right after a program-runtime pass, on one context: where there is no WebGPU,
 * `createDevice()` runs on the call layer's WebGL2 context. A pass once left `INVALID_ENUM` there,
 * detaching colour attachments past `MAX_COLOR_ATTACHMENTS`, and this kernel call's `getError()`
 * then failed with `WebGL2 error 0x500` (`src/runtime/gl-draw.test.ts` holds the pass alone).
 * Resolves to what `exposure` wrote over `i / 4`, for `i` below 8.
 */
export async function passThenKernel(): Promise<number[]> {
  await program(4, 4, [0]);
  const xs = Float32Array.from({ length: 8 }, (_, i) => i / 4);
  await exposure(1, xs);
  return [...xs];
}
