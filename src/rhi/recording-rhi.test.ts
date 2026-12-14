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
