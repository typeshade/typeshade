import type { RhiDepthStencilState, RhiRenderPipelineDesc } from '../rhi.js';

/** The WebGPU `depthStencil` of a pipeline. A bias key appears only when its value is not 0, and
 *  the four stencil fields whenever the state has a stencil test (proposal 0064). */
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

/** The WebGPU `multisample` entries of a pipeline: none for the default count 1 and mask, and
 *  each field only when it differs from its default (proposal 0064). */
export const multisampleOf = (m: RhiRenderPipelineDesc['multisample']): object =>
  m.count === 1 && m.mask === 0xffffffff
    ? {}
    : {
        multisample: {
          ...(m.count !== 1 ? { count: m.count } : {}),
          ...(m.mask !== 0xffffffff ? { mask: m.mask } : {}),
        },
      };
