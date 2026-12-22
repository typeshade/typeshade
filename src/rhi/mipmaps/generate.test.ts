// Verifies: Rule 11.11.

import { describe, expect, it } from 'bun:test';
import { downsample } from '../../core/mip-filter.js';
import { cpuDevice } from '../cpu.js';
import { recordingRhi } from '../recording-rhi.js';
import { webgpuDevice } from '../webgpu.js';
import { recordMipmaps } from './generate.js';

const options = (format: string, size: number, levels: number) =>
  ({ size: [size, size, 1], format, mipLevelCount: levels, usage: ['render', 'sampled'] }) as const;

describe('recordMipmaps on a device that records its calls', () => {
  it('draws one pass into each level 1 and up, reading the level before it', () => {
    const rec = recordingRhi();
    const texture = rec.rhi.createTexture(options('rgba8unorm', 8, 4));
    recordMipmaps(rec.rhi, rec.rhi.createCommandEncoder(), texture);
    const views = rec.passDescs.map(
      (d) => (d.colorAttachments[0]!.view as unknown as { desc: object }).desc,
    );
    expect(views).toEqual([1, 2, 3].map((n) => ({ baseMipLevel: n, mipLevelCount: 1 })));
    expect(rec.log.filter((l) => l.startsWith('draw(3'))).toHaveLength(3);
    expect(rec.log.filter((l) => l === 'createRenderPipelineSync')).toHaveLength(1);
  });

  it('makes a pipeline for each format once for the device', () => {
    const rec = recordingRhi({ features: ['EXT_color_buffer_float'] });
    for (const format of ['rgba8unorm', 'r32float', 'rgba8unorm', 'r32float'])
      recordMipmaps(
        rec.rhi,
        rec.rhi.createCommandEncoder(),
        rec.rhi.createTexture(options(format, 4, 2)),
      );
    expect(rec.pipelines).toBe(2);
    const other = recordingRhi();
    recordMipmaps(
      other.rhi,
      other.rhi.createCommandEncoder(),
      other.rhi.createTexture(options('rgba8unorm', 4, 2)),
    );
    expect(other.pipelines).toBe(1);
  });

  it('records nothing for a texture of one level, and refuses an snorm format of one level', () => {
    const rec = recordingRhi();
    recordMipmaps(
      rec.rhi,
      rec.rhi.createCommandEncoder(),
      rec.rhi.createTexture(options('rgba8unorm', 4, 1)),
    );
    expect(rec.pipelines).toBe(0);
    expect(() =>
      recordMipmaps(
        rec.rhi,
        rec.rhi.createCommandEncoder(),
        rec.rhi.createTexture(options('rgba8snorm', 4, 1)),
      ),
    ).toThrow(/^generateMipmaps\(\): a rgba8snorm texture is not supported/);
  });
});

describe('recordMipmaps on the CPU device', () => {
  it('runs the filter rule when the encoder is submitted, not before', async () => {
    const device = cpuDevice();
    const texture = device.createTexture(options('rgba8unorm', 4, 3));
    const base = Uint8Array.from({ length: 64 }, (_, i) => (i * 29) % 256);
    device.writeTexture(texture, base, { bytesPerRow: 16, width: 4, height: 4 });
    const encoder = device.createCommandEncoder();
    recordMipmaps(device, encoder, texture);
    expect(Array.from(await device.readTexture(texture, 4, { mipLevel: 1 }))).toEqual(
      new Array(16).fill(0),
    );
    await device.submit([encoder]);
    const level1 = downsample(base, 4, 4, 4, 'unorm');
    expect(Array.from(await device.readTexture(texture, 4, { mipLevel: 1 }))).toEqual(
      Array.from(level1.texels),
    );
    expect(Array.from(await device.readTexture(texture, 4, { mipLevel: 2 }))).toEqual(
      Array.from(downsample(level1.texels, 2, 2, 4, 'unorm').texels),
    );
  });

  it('refuses a format it cannot hold at record time', () => {
    const device = cpuDevice();
    const texture = device.createTexture(options('rgba16float', 4, 2));
    expect(() => recordMipmaps(device, device.createCommandEncoder(), texture)).toThrow(
      new TypeError(
        'generateMipmaps(): a rgba16float texture is not supported yet on the CPU tier (Rule 11.7).',
      ),
    );
  });
});

describe('createRenderPipelineSync', () => {
  it('is refused by a WebGPU device that has no synchronous createRenderPipeline', () => {
    const native = { features: new Set<string>(), limits: {} };
    expect(() =>
      webgpuDevice(native as never).createRenderPipelineSync({
        layouts: [],
        module: {} as never,
        vertex: { entryPoint: 'vs', buffers: [] },
        primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
        multisample: { count: 1, mask: 1 },
      }),
    ).toThrow(new TypeError('This WebGPU device has no synchronous createRenderPipeline.'));
  });
});
