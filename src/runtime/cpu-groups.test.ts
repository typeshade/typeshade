// Verifies: Rule 6.1, Rule 11.11
// A program whose bindings sit in more than one bind group runs on the CPU tier and gives the
// words and the pixels of the same program in group 0 (change 0190, test 6; OD-9).

import { describe, expect, it } from 'vitest';
import { compile } from '../compiler/ts/compile.js';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import type { RhiBuffer } from '../rhi/rhi.js';
import { cpuRuntime } from './cpu.js';
import type { RuntimeImpl } from './runtime.js';

function manifestWithCpu(source: string): Pack {
  const r = compile(source);
  expect(r.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const pack = packModule(r.module);
  Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  return pack;
}

const scale = (params: string, xs: string): string => `"use typeshade";
class Params {
  scale: f32;
}
declare const params: ${params};
declare const xs: ${xs};
declare const out: storage<array<f32>, "read_write">;
@compute([4, 1, 1]) export function scale(g: builtin<"global_invocation_id">): void {
  out[g.x] = xs[g.x] * params.scale + f32(g.x);
}
`;

const quad = (tint: string): string => `"use typeshade";
class Tint {
  c: vec4;
}
declare const tint: ${tint};
@vertex export function vs(q: location<0, vec2>): builtin<"position"> {
  return vec4(q, 0., 1.);
}
@fragment export function fs(): vec4 {
  return tint.c;
}
`;

async function dispatchWords(source: string): Promise<number[]> {
  const rt = cpuRuntime() as unknown as RuntimeImpl;
  const pipeline = await rt.load(manifestWithCpu(source)).compute('scale');
  const out = rt.rhi.createBuffer({ size: 32, usage: ['storage', 'copy-src'] });
  const xs = Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const f = rt.frame();
  f.dispatch(pipeline, { params: { scale: 0.5 }, xs, out }, 2);
  await f.submit();
  const read = rt.rhi.createBuffer({ size: 32, usage: ['map-read', 'copy-dst'] });
  const encoder = rt.rhi.createCommandEncoder();
  encoder.copyBufferToBuffer(out as RhiBuffer, 0, read, 0, 32);
  await rt.rhi.submit([encoder]);
  const words = [...new Float32Array(await rt.rhi.readBuffer(read))];
  rt.destroy();
  return words;
}

async function drawPixels(source: string): Promise<number[]> {
  const rt = cpuRuntime();
  const pipeline = await rt.load(manifestWithCpu(source)).render({
    targets: [{ format: 'rgba8unorm' }],
  });
  const target = rt.texture({ size: [4, 4], format: 'rgba8unorm' });
  const f = rt.frame();
  f.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) =>
    p.draw(
      pipeline,
      { tint: { c: [1, 0.2, 0.6, 1] } },
      { vertices: new Float32Array([-1, -1, 3, -1, -1, 3]), count: 3 },
    ),
  );
  await f.submit();
  const px = [...(await target.read())];
  rt.destroy();
  return px;
}

describe('the CPU tier with bindings in more than one group (change 0190)', () => {
  it('dispatches a program whose bindings sit in groups 1 and 2 as it does in group 0', async () => {
    const plain = await dispatchWords(scale('uniform<Params>', 'storage<array<f32>>'));
    const grouped = await dispatchWords(
      scale('group<1, uniform<Params>>', 'group<2, storage<array<f32>>>'),
    );
    expect(plain).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((x, i) => x * 0.5 + i));
    expect(grouped).toEqual(plain);
  });

  it('draws a program whose uniform sits in group 1 as it does in group 0', async () => {
    const plain = await drawPixels(quad('uniform<Tint>'));
    const grouped = await drawPixels(quad('group<1, uniform<Tint>>'));
    expect(plain.slice(0, 4)).toEqual([255, 51, 153, 255]);
    expect(grouped).toEqual(plain);
  });
});
