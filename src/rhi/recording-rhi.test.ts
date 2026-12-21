import { describe, expect, it } from 'bun:test';
import { recordingRhi } from './recording-rhi.js';

describe('the recording double of the RHI', () => {
  it('records every argument of a draw and of an indexed draw', () => {
    const { rhi, log } = recordingRhi();
    const pass = rhi.createCommandEncoder().beginRenderPass({ colorAttachments: [] });
    pass.draw(3, 2, 4, 5);
    pass.drawIndexed(6, 2, 3, 4, 5);
    pass.drawIndexed(6);
    expect(log.filter((e) => e.startsWith('draw'))).toEqual([
      'draw(3,2,4,5)',
      'drawIndexed(6,2,3,4,5)',
      'drawIndexed(6)',
    ]);
  });

  it('records the buffer and the byte offset of an indirect draw', () => {
    const { rhi, log } = recordingRhi();
    const record = rhi.createBuffer({ size: 32, usage: ['indirect', 'copy-dst'] });
    const pass = rhi.createCommandEncoder().beginRenderPass({ colorAttachments: [] });
    pass.drawIndirect(record, 0);
    pass.drawIndexedIndirect(record, 16);
    expect(log.filter((e) => e.includes('Indirect'))).toEqual([
      'drawIndirect(buffer#0,0)',
      'drawIndexedIndirect(buffer#0,16)',
    ]);
  });
});

describe('recordingRhi readTexture', () => {
  it('returns the size of the level that it reads', async () => {
    const { rhi } = recordingRhi();
    const t = rhi.createTexture({
      size: [8, 4, 1],
      format: 'rgba8unorm',
      mipLevelCount: 4,
      usage: ['sampled', 'copy-src'],
    });
    expect((await rhi.readTexture(t, 4)).length).toBe(8 * 4 * 4);
    expect((await rhi.readTexture(t, 4, { mipLevel: 1 })).length).toBe(4 * 2 * 4);
    expect((await rhi.readTexture(t, 4, { mipLevel: 3 })).length).toBe(1 * 1 * 4);
  });

  it('records the layer, the level and the region of a write and a read', async () => {
    const rec = recordingRhi();
    const t = rec.rhi.createTexture({
      size: [4, 4, 3],
      format: 'r8unorm',
      usage: ['sampled', 'copy-dst', 'copy-src'],
    });
    expect((t as unknown as { layers: number }).layers).toBe(3);
    const region = { bytesPerRow: 2, width: 2, height: 1, layer: 2, origin: [1, 3] } as const;
    rec.rhi.writeTexture(t, Uint8Array.of(7, 8), region);
    rec.rhi.writeTexture(t, Uint8Array.of(1), { bytesPerRow: 1, width: 1, height: 1 });
    await rec.rhi.readTexture(t, 1, { layer: 1 });
    await rec.rhi.readTexture(t, 1);
    expect(rec.textureWrites.map((w) => [w.mipLevel, w.layer])).toEqual([
      [0, 2],
      [0, 0],
    ]);
    expect(rec.textureWrites[0]!.region).toBe(region);
    expect(rec.reads.map((r) => [r.mipLevel, r.layer])).toEqual([
      [0, 1],
      [0, 0],
    ]);
  });
});
