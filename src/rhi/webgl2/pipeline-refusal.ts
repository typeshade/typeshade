import type { RhiRenderPipelineDesc } from '../rhi.js';

export function refuseMultisample(desc: RhiRenderPipelineDesc): void {
  if (desc.multisample.count !== 1)
    throw new TypeError(
      `${desc.label ?? 'A render pipeline'}: a multisampled target is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).`,
    );
}
