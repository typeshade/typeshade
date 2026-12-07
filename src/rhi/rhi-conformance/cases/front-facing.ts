import {
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  XY_BUFFERS,
  image,
  VERTEX_Q,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const frontFacing: ConformanceCase = {
  name: 'front_facing: true for a counter-clockwise triangle in clip space, false for a clockwise one',
  covers: ['draw'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(
      device,
      {
        wgsl: `@vertex fn vs(@location(0) q: vec2f) -> @builtin(position) vec4f { return vec4f(q, 0.0, 1.0); }
@fragment fn fs(@builtin(front_facing) f: bool) -> @location(0) vec4f {
  return select(vec4f(0.4, 0.4, 0.4, 1.0), vec4f(1.0, 1.0, 1.0, 1.0), f);
}`,
        vertex: VERTEX_Q.vertex,
        fragment: `#version 300 es
precision highp float;
layout(location = 0) out vec4 o;
void main() { o = gl_FrontFacing ? vec4(1.0) : vec4(0.4, 0.4, 0.4, 1.0); }
`,
        shade: `"use typeshade";
@vertex export function vs(q: location<0, vec2>): builtin<"position"> {
  return vec4(q, 0., 1.);
}
@fragment export function fs(f: builtin<"front_facing">): vec4 {
  if (f) {
    return vec4(1., 1., 1., 1.);
  }
  return vec4(0.4, 0.4, 0.4, 1.);
}
`,
      },
      [],
      { buffers: XY_BUFFERS },
    );
    const vertices = vertexBuffer(device, [-1, -1, 0, -1, -1, 1, 0, -1, 0, 1, 1, -1]);
    const got = await renderFrame(device, { size: [4, 4], clear: [0, 0, 0, 1] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout));
      pass.setVertexBuffer(0, vertices);
      pass.draw(6);
    });
    const want = image(4, 4, (x, y) => {
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (cy > 2 * cx) return [255, 255, 255, 255];
      if (cx > 2 && cx < 2 + cy / 2) return [102, 102, 102, 255];
      return [0, 0, 0, 255];
    });
    return { got, want };
  },
};
