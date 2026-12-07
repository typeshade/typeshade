import { pipelineOf, renderFrame, bind, uniform, image, UNIFORM_ENTRY } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const depthTest: ConformanceCase = {
  name: 'a depth test: depth 0 to 1, less, written; the nearest of three triangles stays',
  covers: ['beginRenderPass'],
  refusedOnCpu: 'a depth or stencil test',
  async run(device) {
    const { pipeline, layout } = await pipelineOf(
      device,
      {
        wgsl: `struct U { c: vec4f, z: vec4f }
@group(0) @binding(0) var<uniform> u: U;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, u.z.x, 1.0);
}
@fragment fn fs() -> @location(0) vec4f { return u.c; }`,
        vertex: `#version 300 es
layout(std140) uniform U { vec4 c; vec4 z; } u;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, u.z.x, 1.0);
}
`,
        fragment: `#version 300 es
precision highp float;
layout(std140) uniform U { vec4 c; vec4 z; } u;
layout(location = 0) out vec4 o;
void main() { o = u.c; }
`,
        shade: `"use typeshade";
class U {
  c: vec4;
  z: vec4;
}
declare const u: uniform<U>;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  const p = vec2(f32((i << u32(1)) & u32(2)), f32(i & u32(2)));
  return vec4(p * 2. - vec2(1., 1.), u.z.x, 1.);
}
@fragment export function fs(): vec4 {
  return u.c;
}
`,
      },
      [UNIFORM_ENTRY],
      { depth: true },
    );
    const draws = [
      [1, 0, 0, 1, 0.75],
      [0, 1, 0, 1, 0.25],
      [0, 0, 1, 1, 0.5],
    ];
    const frame = { size: [4, 4], clear: [0, 0, 0, 1], depth: 'depth24plus' } as const;
    const got = await renderFrame(device, frame, (pass) => {
      pass.setPipeline(pipeline);
      for (const [r, g, b, a, z] of draws) {
        pass.setBindGroup(
          0,
          bind(device, layout, { buffer: uniform(device, [r!, g!, b!, a!, z!, 0, 0, 0]) }),
        );
        pass.draw(3);
      }
    });
    return { got, want: image(4, 4, () => [0, 255, 0, 255]) };
  },
};
