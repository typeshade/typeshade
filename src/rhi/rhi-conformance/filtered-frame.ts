import { STAGE, type RhiDevice } from '../rhi.js';
import {
  FULL_SCREEN_WGSL,
  FULL_SCREEN_SHADE,
  FULL_SCREEN_GLSL,
  pipelineOf,
  renderFrame,
  bind,
} from './helpers.js';

const FILTERED = [0, 252] as const;

export async function filteredFrame(device: RhiDevice, w: number): Promise<number[]> {
  const texels = FILTERED.flatMap((v) => [v, v, v, 255]);
  const tex = device.createTexture({
    size: [2, 1, 1],
    format: 'rgba8unorm',
    usage: ['sampled', 'copy-dst'],
  });
  device.writeTexture(tex, new Uint8Array(texels), { bytesPerRow: 8, width: 2, height: 1 });
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'nearest',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
  });
  const size = `${String(w)}.0, 1.0`;
  const { pipeline, layout } = await pipelineOf(
    device,
    {
      wgsl: `@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
${FULL_SCREEN_WGSL}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return textureSample(tex, smp, p.xy / vec2f(${size}));
}`,
      vertex: FULL_SCREEN_GLSL,
      fragment: `#version 300 es
precision highp float;
uniform highp sampler2D tex;
layout(location = 0) out vec4 o;
void main() { o = texture(tex, gl_FragCoord.xy / vec2(${size})); }
`,
      shade: `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
${FULL_SCREEN_SHADE}
@fragment export function fs(p: builtin<"position">): vec4 {
  return textureSample(tex, smp, p.xy / vec2(${size}));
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
  return renderFrame(device, { size: [w, 1], clear: [0, 0, 0, 0] }, (pass) => {
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind(device, layout, { view: device.createView(tex) }, { sampler }));
    pass.draw(3);
  });
}

export const grey = (v: number): number[] => [v, v, v, 255];
