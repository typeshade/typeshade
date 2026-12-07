import type { RhiRenderPassDesc } from './rhi.js';

export function checkClearValues(desc: RhiRenderPassDesc): void {
  for (const a of desc.colorAttachments)
    if (a.clearValue.length !== 4)
      throw new TypeError(
        `beginRenderPass: clearValue has ${a.clearValue.length} numbers; a colour has 4.`,
      );
}
