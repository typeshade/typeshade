import type { RhiRenderPipelineDesc } from '../rhi.js';
import { glVertexFormat } from './vertex-format.js';

export function refuseMultisample(desc: RhiRenderPipelineDesc): void {
  if (desc.multisample.count !== 1)
    throw new TypeError(
      `${desc.label ?? 'A render pipeline'}: a multisampled target is not supported yet on the WebGL2 tier (Rule 10.5, Rule 11.11).`,
    );
}

export function refuseTargetsApart(desc: RhiRenderPipelineDesc): void {
  const [first, ...others] = desc.fragment?.targets ?? [];
  for (const t of others)
    if (
      JSON.stringify(t.blend) !== JSON.stringify(first?.blend) ||
      (t.writeMask ?? 15) !== (first?.writeMask ?? 15)
    )
      throw new TypeError(
        `${desc.label ?? 'A render pipeline'}: targets that blend or mask apart are not supported yet on the WebGL2 tier (Rule 11.11); give its targets one blend and one writeMask.`,
      );
}

export function refuseClamp(desc: RhiRenderPipelineDesc, clampExtension: boolean): void {
  const bias = desc.depthStencil?.bias;
  const clamp = bias?.clamp ?? 0;
  const offsets = bias !== undefined && (bias.constant !== 0 || bias.slopeScale !== 0);
  if (clamp !== 0 && offsets && !clampExtension)
    throw new TypeError(
      `${desc.label ?? 'A render pipeline'} sets depth.bias.clamp to ${clamp}; a non-zero clamp is not supported yet on the WebGL2 tier without EXT_polygon_offset_clamp (Rule 11.11), and this context lacks it.`,
    );
}

export function refuseVertexFormats(desc: RhiRenderPipelineDesc): void {
  for (const buffer of desc.vertex.buffers)
    for (const a of buffer.attributes) glVertexFormat(a.format);
}
