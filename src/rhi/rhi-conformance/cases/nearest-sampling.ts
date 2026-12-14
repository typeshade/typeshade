import { STAGE } from '../../rhi.js';
import {
  FULL_SCREEN_WGSL,
  FULL_SCREEN_SHADE,
  FULL_SCREEN_GLSL,
  pipelineOf,
  renderFrame,
  bind,
  image,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const nearestSampling: ConformanceCase = {
  name: 'a texture sampled nearest, its row 0 at the top',
  covers: ['createSampler'],
  refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
  async run(device) {
    const texels = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255];
    const tex = device.createTexture({
      size: [2, 2, 1],
      format: 'rgba8unorm',
      usage: ['sampled', 'copy-dst'],
    });
    device.writeTexture(tex, new Uint8Array(texels), { bytesPerRow: 8, width: 2, height: 2 });
    const sampler = device.createSampler({
      magFilter: 'nearest',
      minFilter: 'nearest',
      mipmapFilter: 'nearest',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
      addressModeW: 'clamp-to-edge',
    });
    const { pipeline, layout } = await pipelineOf(
      device,
      {
        wgsl: `@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
${FULL_SCREEN_WGSL}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return textureSample(tex, smp, p.xy / 4.0);
}`,
        vertex: FULL_SCREEN_GLSL,
        fragment: `#version 300 es
precision highp float;
uniform highp sampler2D tex;
layout(location = 0) out vec4 o;
void main() { o = texture(tex, gl_FragCoord.xy / 4.0); }
`,
        shade: `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
${FULL_SCREEN_SHADE}
@fragment export function fs(p: builtin<"position">): vec4 {
  return textureSample(tex, smp, p.xy / 4.);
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
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 0] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { view: device.createView(tex) }, { sampler }));
      pass.draw(3);
    });
    const want = image(4, 4, (x, y) => {
      const i = ((y >> 1) * 2 + (x >> 1)) * 4;
      return texels.slice(i, i + 4);
    });
    return { got, want };
  },
};
