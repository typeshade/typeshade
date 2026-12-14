import type { RhiDepthStencilState, RhiRenderPipelineDesc } from '../rhi.js';

export function depthStencilOf(d: RhiDepthStencilState): object {
  const b = d.bias;
  const s = d.stencil;
  return {
    format: d.format,
    depthCompare: d.compare,
    depthWriteEnabled: d.write,
    ...(b.constant !== 0 ? { depthBias: b.constant } : {}),
    ...(b.slopeScale !== 0 ? { depthBiasSlopeScale: b.slopeScale } : {}),
    ...(b.clamp !== 0 ? { depthBiasClamp: b.clamp } : {}),
    ...(s !== undefined
      ? {
          stencilFront: { ...s.front },
          stencilBack: { ...s.back },
          stencilReadMask: s.readMask,
          stencilWriteMask: s.writeMask,
        }
      : {}),
  };
}

export const multisampleOf = (m: RhiRenderPipelineDesc['multisample']): object =>
  m.count === 1 && m.mask === 0xffffffff
    ? {}
    : {
        multisample: {
          ...(m.count !== 1 ? { count: m.count } : {}),
          ...(m.mask !== 0xffffffff ? { mask: m.mask } : {}),
        },
      };
