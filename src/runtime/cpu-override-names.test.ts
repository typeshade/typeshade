import { describe, expect, it } from 'bun:test';
import { packModule } from '../compiler/ts/pack.js';
import type { Pack } from '../core/manifest-types.js';
import { CPU_PROGRAM } from '../rhi/cpu-program.js';
import type { RhiBuffer } from '../rhi/rhi.js';
import { bothTake } from '../testing/both-halves.js';
import { cpuProgramOf } from '../testing/cpu-program.js';
import { cpuRuntime } from './cpu.js';
import type { RuntimeImpl } from './runtime.js';

type Constants = Readonly<Record<string, number | boolean>>;

function manifestWithCpu(source: string): Pack {
  const pack = packModule(bothTake(source).result.module);
  Object.defineProperty(pack, CPU_PROGRAM, { value: cpuProgramOf(source) });
  return pack;
}

async function dispatched(source: string, constants: Constants | undefined): Promise<number> {
  const rt = cpuRuntime() as unknown as RuntimeImpl;
  const program = rt.load(manifestWithCpu(source));
  const pipeline = await program.compute('main', constants === undefined ? {} : { constants });
  const out = rt.rhi.createBuffer({ size: 4, usage: ['storage', 'copy-src'] });
  const f = rt.frame();
  f.dispatch(pipeline, { out }, 1);
  await f.submit();
  const read = rt.rhi.createBuffer({ size: 4, usage: ['map-read', 'copy-dst'] });
  const encoder = rt.rhi.createCommandEncoder();
  encoder.copyBufferToBuffer(out as RhiBuffer, 0, read, 0, 4);
  await rt.rhi.submit([encoder]);
  const [value] = new Float32Array(await rt.rhi.readBuffer(read));
  rt.destroy();
  return value!;
}

async function drawn(source: string, constants: Constants | undefined): Promise<number[]> {
  const rt = cpuRuntime();
  const pipeline = await rt.load(manifestWithCpu(source)).render({
    targets: [{ format: 'rgba8unorm' }],
    ...(constants === undefined ? {} : { constants }),
  });
  const target = rt.texture({ size: [1, 1], format: 'rgba8unorm' });
  const f = rt.frame();
  f.pass({ color: [{ target, clear: [0, 0, 0, 1] }] }, (p) => p.draw(pipeline, {}, { count: 3 }));
  await f.submit();
  const pixel = [...(await target.read())];
  rt.destroy();
  return pixel;
}

const compute = (declaration: string, value: string): string => `"use typeshade";
declare const out: storage<array<f32>, "read_write">;
${declaration}
@compute([1]) export function main(): void { out[0] = ${value}; }
`;

const TRIANGLE = `"use typeshade";
const active: override<f32> = 0.;
const sampler: override<f32> = 1.;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  return vec4(f32(i32(i) % 2) * 4. - 1., f32(i32(i) / 2) * 4. * sampler - 1., 0., 1.);
}
@fragment export function fs(): vec4 { return vec4(active, 0., 1., 1.); }
`;

describe('an override that WGSL respells takes its value on the CPU tier (issue #2804)', () => {
  for (const name of ['active', 'sampler', 'plain'])
    it(`gives a dispatch the value of "${name}"`, async () => {
      const source = compute(`const ${name}: override<f32> = 2.;`, name);
      expect(await dispatched(source, undefined)).toBe(2);
      expect(await dispatched(source, { [name]: 5 })).toBe(5);
    });

  it('keeps two overrides apart when one has the WGSL spelling of the other', async () => {
    const source = compute(
      'const active: override<f32> = 2.;\nconst active_: override<f32> = 3.;',
      'active * 10. + active_',
    );
    expect(await dispatched(source, { active: 5 })).toBe(53);
    expect(await dispatched(source, { active_: 7 })).toBe(27);
    expect(await dispatched(source, { active: 5, active_: 7 })).toBe(57);
  });

  it('gives both stages of a draw their values', async () => {
    expect(await drawn(TRIANGLE, undefined)).toEqual([0, 0, 255, 255]);
    expect(await drawn(TRIANGLE, { active: 1 })).toEqual([255, 0, 255, 255]);
    expect(await drawn(TRIANGLE, { active: 1, sampler: 0 })).toEqual([0, 0, 0, 255]);
  });
});
