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

export const framebufferPosition: ConformanceCase = {
  name: 'the framebuffer position: row 0 at the top, as WebGPU draws it',
  covers: ['draw'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(
      device,
      {
        wgsl: `${FULL_SCREEN_WGSL}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(floor(p.x) / 255.0, floor(p.y) / 255.0, 0.0, 1.0);
}`,
        vertex: FULL_SCREEN_GLSL,
        fragment: `#version 300 es
precision highp float;
layout(location = 0) out vec4 o;
void main() { o = vec4(floor(gl_FragCoord.x) / 255.0, floor(gl_FragCoord.y) / 255.0, 0.0, 1.0); }
`,
        shade: `"use typeshade";
${FULL_SCREEN_SHADE}
@fragment export function fs(p: builtin<"position">): vec4 {
  return vec4(floor(p.x) / 255., floor(p.y) / 255., 0., 1.);
}
`,
      },
      [],
    );
    const got = await renderFrame(device, { size: [6, 5], clear: [0, 0, 0, 0] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout));
      pass.draw(3);
    });
    return { got, want: image(6, 5, (x, y) => [x, y, 0, 255]) };
  },
};
