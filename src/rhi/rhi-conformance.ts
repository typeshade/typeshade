import type { RhiDevice } from './rhi.js';
import { bufferCopy } from './rhi-conformance/cases/buffer-copy.js';
import { textureWriteRead } from './rhi-conformance/cases/texture-write-read.js';
import { clearPass } from './rhi-conformance/cases/clear-pass.js';
import { uniformTriangle } from './rhi-conformance/cases/uniform-triangle.js';
import { framebufferPosition } from './rhi-conformance/cases/framebuffer-position.js';
import { indexedInstancedQuad } from './rhi-conformance/cases/indexed-instanced-quad.js';
import { nearestSampling } from './rhi-conformance/cases/nearest-sampling.js';
import { depthTest } from './rhi-conformance/cases/depth-test.js';
import { viewportScissor } from './rhi-conformance/cases/viewport-scissor.js';
import { blendConstant } from './rhi-conformance/cases/blend-constant.js';
import { culling } from './rhi-conformance/cases/culling.js';
import { stencilReference } from './rhi-conformance/cases/stencil-reference.js';
import { nativeTexture } from './rhi-conformance/cases/native-texture.js';
import { validationScope } from './rhi-conformance/cases/validation-scope.js';
import { computeDispatch } from './rhi-conformance/cases/compute-dispatch.js';
import { indirectDispatch } from './rhi-conformance/cases/indirect-dispatch.js';
import { indirectDraw } from './rhi-conformance/cases/indirect-draw.js';
import { perspectiveInterpolation } from './rhi-conformance/cases/perspective-interpolation.js';
import { flatInterpolation } from './rhi-conformance/cases/flat-interpolation.js';
import { flatIndexed } from './rhi-conformance/cases/flat-indexed.js';
import { flatIndexedCopy } from './rhi-conformance/cases/flat-indexed-copy.js';
import { flatStrip } from './rhi-conformance/cases/flat-strip.js';
import { clipping } from './rhi-conformance/cases/clipping.js';
import { fillRule } from './rhi-conformance/cases/fill-rule.js';
import { frontFacing } from './rhi-conformance/cases/front-facing.js';
import { writeMask } from './rhi-conformance/cases/write-mask.js';
import { linearMagnification } from './rhi-conformance/cases/linear-magnification.js';
import { linearMinification } from './rhi-conformance/cases/linear-minification.js';
import { unknownTopology } from './rhi-conformance/cases/unknown-topology.js';
import { twoTargetsAgree } from './rhi-conformance/cases/two-targets-agree.js';
import { depthBiasClamp } from './rhi-conformance/cases/depth-bias-clamp.js';
import { boundRange } from './rhi-conformance/cases/bound-range.js';
import { vertexFormats } from './rhi-conformance/cases/vertex-formats.js';
import { writePastEnd } from './rhi-conformance/cases/write-past-end.js';
import { copyPastEnd } from './rhi-conformance/cases/copy-past-end.js';
import { clearValueLength } from './rhi-conformance/cases/clear-value-length.js';
import { firstVertex } from './rhi-conformance/cases/first-vertex.js';
import { firstIndex } from './rhi-conformance/cases/first-index.js';
import { baseVertex } from './rhi-conformance/cases/base-vertex.js';
import { firstInstance } from './rhi-conformance/cases/first-instance.js';
import { readDestroyed } from './rhi-conformance/cases/read-destroyed.js';
import { mipChainRead } from './rhi-conformance/cases/mip-chain-read.js';
import { mipTrilinear } from './rhi-conformance/cases/mip-trilinear.js';
import { mipLodClamp } from './rhi-conformance/cases/mip-lod-clamp.js';
import { mipRenderLevel } from './rhi-conformance/cases/mip-render-level.js';
import { mipSampleWhileRendering } from './rhi-conformance/cases/mip-sample-while-rendering.js';
import { mipDefaultSamplerOneLevel } from './rhi-conformance/cases/mip-default-sampler-one-level.js';
import { mipGenerateUnorm8 } from './rhi-conformance/cases/mip-generate-unorm8.js';
import { mipGenerateWorkedCases } from './rhi-conformance/cases/mip-generate-worked-cases.js';
import { mipGenerateRgb10a2 } from './rhi-conformance/cases/mip-generate-rgb10a2.js';
import { mipGenerateFloatEven } from './rhi-conformance/cases/mip-generate-float-even.js';
import { textureRegionWrite } from './rhi-conformance/cases/texture-region-write.js';
import { textureLayerWrite } from './rhi-conformance/cases/texture-layer-write.js';
import { textureLevelWrite } from './rhi-conformance/cases/texture-level-write.js';
import { textureBgraWrite } from './rhi-conformance/cases/texture-bgra-write.js';
import type { CaseResult, ConformanceCase } from './rhi-conformance/types.js';

export const CONFORMANCE: readonly ConformanceCase[] = [
  bufferCopy,
  textureWriteRead,
  clearPass,
  uniformTriangle,
  framebufferPosition,
  indexedInstancedQuad,
  nearestSampling,
  depthTest,
  viewportScissor,
  blendConstant,
  culling,
  stencilReference,
  nativeTexture,
  validationScope,
  computeDispatch,
  indirectDispatch,
  indirectDraw,
  perspectiveInterpolation,
  flatInterpolation,
  flatIndexed,
  flatIndexedCopy,
  flatStrip,
  clipping,
  fillRule,
  frontFacing,
  writeMask,
  linearMagnification,
  linearMinification,
  unknownTopology,
  twoTargetsAgree,
  depthBiasClamp,
  boundRange,
  vertexFormats,
  writePastEnd,
  copyPastEnd,
  clearValueLength,
  readDestroyed,
  firstVertex,
  firstIndex,
  baseVertex,
  firstInstance,
  mipChainRead,
  mipTrilinear,
  mipLodClamp,
  mipRenderLevel,
  mipSampleWhileRendering,
  mipDefaultSamplerOneLevel,
  mipGenerateUnorm8,
  mipGenerateWorkedCases,
  mipGenerateRgb10a2,
  mipGenerateFloatEven,
  textureRegionWrite,
  textureLayerWrite,
  textureLevelWrite,
  textureBgraWrite,
];

export const NOT_REACHED: Readonly<Record<string, string>> = {
  currentTexture:
    "a canvas is the host's: the compile gate draws the program runtime into a WebGPU and a WebGL2 canvas",
  destroy: 'it ends the device the suite runs on; createDevice() and device.dispose() hold it',
};

export async function runCase(device: RhiDevice, c: ConformanceCase): Promise<CaseResult> {
  const { shaderLanguage } = device.caps;
  const refused =
    shaderLanguage === 'cpu'
      ? c.refusedOnCpu
      : shaderLanguage === 'glsl-es300'
        ? c.refusedOnWebgl2
        : undefined;
  try {
    const r = await c.run(device);
    return refused === undefined
      ? { name: c.name, ...r }
      : {
          name: `${c.name}: ran, and the ${shaderLanguage === 'cpu' ? 'CPU' : 'WebGL2'} backend refuses it ("${refused}")`,
        };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return refused !== undefined && message.includes(refused)
      ? { name: c.name, skipped: `refused: ${message}` }
      : { name: `${c.name}: threw ${message}` };
  }
}

export async function runConformance(device: RhiDevice): Promise<CaseResult[]> {
  const out: CaseResult[] = [];
  for (const c of CONFORMANCE) out.push(await runCase(device, c));
  return out;
}

export function differences(r: CaseResult): string[] {
  if (r.skipped !== undefined) return [];
  if (r.got === undefined || r.want === undefined) return [`${r.name}: no answer`];
  if (r.got.length !== r.want.length)
    return [`${r.name}: ${r.got.length} numbers read back, ${r.want.length} expected`];
  const out: string[] = [];
  for (let i = 0; i < r.got.length; i++)
    if (!Object.is(r.got[i], r.want[i]) && r.got[i] !== r.want[i])
      out.push(`${r.name}: number ${i} is ${r.got[i]}, expected ${r.want[i]}`);
  return out;
}
