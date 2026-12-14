import { describe, expect, it } from 'vitest';
import { recordingRhi } from './recording-rhi.js';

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
