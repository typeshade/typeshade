import { STAGE, type RhiDevice, type RhiSamplerDesc } from '../rhi.js';
import {
  FULL_SCREEN_WGSL,
  FULL_SCREEN_SHADE,
  FULL_SCREEN_GLSL,
  pipelineOf,
  renderFrame,
  bind,
} from './helpers.js';

export interface MipLevel {
  readonly width: number;
  readonly height: number;
  readonly bytes: readonly number[];
}

export interface MipFrame {
  readonly levels: readonly MipLevel[];
  readonly declareLevels?: number;
  readonly sampler: Partial<RhiSamplerDesc>;
  readonly lod?: number;
  readonly frame: number;
  readonly uvDivisor: number;
}

export const flatLevel = (size: number, v: number): MipLevel => ({
  width: size,
  height: size,
  bytes: Array.from({ length: size * size }, () => [v, v, v, 255]).flat(),
});

export async function mipFrame(device: RhiDevice, spec: MipFrame): Promise<number[]> {
  const base = spec.levels[0]!;
  const tex = device.createTexture({
    size: [base.width, base.height, 1],
    format: 'rgba8unorm',
    usage: ['sampled', 'copy-dst'],
    ...(spec.declareLevels === undefined ? {} : { mipLevelCount: spec.declareLevels }),
  });
  spec.levels.forEach((l, level) =>
    device.writeTexture(tex, new Uint8Array(l.bytes), {
      bytesPerRow: l.width * 4,
      width: l.width,
      height: l.height,
      mipLevel: level,
    }),
  );
  const sampler = device.createSampler({
    magFilter: 'nearest',
    minFilter: 'nearest',
    mipmapFilter: 'nearest',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
    ...spec.sampler,
  });
  const { pipeline, layout } = await mipPipeline(device, spec.uvDivisor, spec.lod);
  const got = await renderFrame(
    device,
    { size: [spec.frame, spec.frame], clear: [0, 0, 0, 0] },
    (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { view: device.createView(tex) }, { sampler }));
      pass.draw(3);
    },
  );
  device.destroyTexture(tex);
  return got;
}

export async function mipPipeline(device: RhiDevice, uvDivisor: number, lodAt?: number) {
  const uv = `p.xy / ${uvDivisor.toFixed(1)}`;
  const lod = lodAt === undefined ? undefined : lodAt.toFixed(2);
  const wgslCall =
    lod === undefined
      ? `textureSample(tex, smp, ${uv})`
      : `textureSampleLevel(tex, smp, ${uv}, ${lod})`;
  const glslUv = uv.replace('p.xy', 'gl_FragCoord.xy');
  const glslCall =
    lod === undefined ? `texture(tex, ${glslUv})` : `textureLod(tex, ${glslUv}, ${lod})`;
  return pipelineOf(
    device,
    {
      wgsl: `@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
${FULL_SCREEN_WGSL}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return ${wgslCall};
}`,
      vertex: FULL_SCREEN_GLSL,
      fragment: `#version 300 es
precision highp float;
uniform highp sampler2D tex;
layout(location = 0) out vec4 o;
void main() { o = ${glslCall}; }
`,
      shade: `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
${FULL_SCREEN_SHADE}
@fragment export function fs(p: builtin<"position">): vec4 {
  return ${wgslCall};
}
`,
    },
    [
      {
        binding: 0,
        visibility: STAGE.fragment,
        name: 'tex',
        label: 'tex',
        samplerBinding: 1,
        texture: { sampleType: 'float', viewDimension: '2d', multisampled: false },
      },
      { binding: 1, visibility: STAGE.fragment, label: 'smp', sampler: { type: 'filtering' } },
    ],
  );
}
