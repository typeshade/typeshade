import { describe, expect, it } from 'vitest';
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
    expect((await rhi.readTexture(t, 4, 1)).length).toBe(4 * 2 * 4);
    expect((await rhi.readTexture(t, 4, 3)).length).toBe(1 * 1 * 4);
  });
});
