// Verifies: Rule 6.1, Rule 11.11

import { describe, expect, it } from 'bun:test';
import { packModule } from '../compiler/ts/pack.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import type { RhiBuffer } from '../rhi/rhi.js';
import { bothTake } from '../testing/both-halves.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { cpuRuntime } from './cpu.js';
import { createDevice } from './device.js';
import { deriveLimits } from './limits.js';
import type { RuntimeImpl } from './runtime.js';
import { fakeDevice } from './testing/fake-device.js';

const FILES: Readonly<Record<string, string>> = {
  '/p/frame.shade.ts': `"use typeshade";
export declare const unreadFrame: uniform<vec4>;
export declare const xs: storage<array<f32>>;
`,
  '/p/work.shade.ts': `"use typeshade";
export declare const unread: group<1, uniform<vec4>>;
export declare const scale: group<1, uniform<vec4>>;
export declare const out: group<1, storage<array<f32>, "read_write">>;
`,
};

const SOURCE = `"use typeshade";
import { xs } from "./frame.shade.ts";
import { scale, out } from "./work.shade.ts";
@compute([4]) export function main(g: builtin<"global_invocation_id">) {
  out[g.x] = xs[g.x] * scale.x;
}
`;

const options = {
  fileName: '/p/main.shade.ts',
  readDocument: (name: string): string | undefined => FILES[name],
};

function manifest(): ReturnType<typeof packModule> {
  const { result } = bothTake(SOURCE, {
    fileName: options.fileName,
    compile: { readDocument: options.readDocument },
  });
  const pack = packModule(result.module);
  Object.defineProperty(pack, CPU_PROGRAM, {
    value: cpuProgramOf(SOURCE, options.fileName, options.readDocument),
  });
  return pack;
}

const values = () => ({
  xs: Float32Array.from([1, 2, 3, 4]),
  scale: [3, 0, 0, 0],
});

describe('a program with a gap in group 0 and in group 1', () => {
  it('lays out and binds each binding at its slot on WebGPU', async () => {
    const fake = fakeDevice();
    const device = await createDevice({ device: fake.device });
    const pipeline = await device.load(manifest()).compute();
    const frame = device.frame();
    frame.dispatch(pipeline, { ...values(), out: new Float32Array(4) }, 1);
    await frame.submit();
    const slots = (entries: readonly { binding: number }[]) => entries.map((e) => e.binding);
    const layouts = fake.layouts as { entries: { binding: number }[] }[];
    expect(layouts.map((l) => slots(l.entries))).toEqual([[1], [1, 2]]);
    expect(fake.groups.map((g) => slots(g.entries))).toEqual([[1], [1, 2]]);
  });

  it('asks for the highest slot plus one', () => {
    expect(deriveLimits([manifest()], false)['maxBindingsPerBindGroup']).toBe(3);
  });

  it('computes through the gap on the CPU tier', async () => {
    const runtime = cpuRuntime() as unknown as RuntimeImpl;
    const pipeline = await runtime.load(manifest()).compute('main');
    const out = runtime.rhi.createBuffer({ size: 16, usage: ['storage', 'copy-src'] });
    const frame = runtime.frame();
    frame.dispatch(pipeline, { ...values(), out }, 1);
    await frame.submit();
    const read = runtime.rhi.createBuffer({ size: 16, usage: ['map-read', 'copy-dst'] });
    const encoder = runtime.rhi.createCommandEncoder();
    encoder.copyBufferToBuffer(out as RhiBuffer, 0, read, 0, 16);
    await runtime.rhi.submit([encoder]);
    expect([...new Float32Array(await runtime.rhi.readBuffer(read))]).toEqual([3, 6, 9, 12]);
    runtime.destroy();
  });
});
