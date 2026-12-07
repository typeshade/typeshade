import type { RhiRenderPipelineDesc } from '../rhi.js';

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
