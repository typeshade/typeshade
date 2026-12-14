import { STAGE } from '../../rhi.js';
import {
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  indexBuffer,
  XY_BUFFERS,
  image,
  unorm8,
} from '../helpers.js';
import type { ConformanceCase } from '../types.js';

export const firstInstance: ConformanceCase = {
  name: 'a draw from a first instance reads instance_index as the first instance plus the instance',
  covers: ['draw', 'drawIndexed'],
  async run(device) {
    const { pipeline, layout } = await pipelineOf(
      device,
      {
        wgsl: `@group(0) @binding(0) var<storage, read> colours: array<vec4f>;
struct Out { @builtin(position) p: vec4f, @location(0) @interpolate(flat) c: vec4f }
@vertex fn vs(@location(0) q: vec2f, @builtin(instance_index) k: u32) -> Out {
  return Out(vec4f(q.x + f32(k), q.y, 0.0, 1.0), colours[k]);
}
@fragment fn fs(@location(0) @interpolate(flat) c: vec4f) -> @location(0) vec4f { return c; }`,
        vertex: `#version 300 es
uniform highp sampler2D colours;
uniform highp uint typeshade_first_instance;
layout(location = 0) in vec2 q;
flat out vec4 c;
float word(int i) { return texelFetch(colours, ivec2(i % 2048, i / 2048), 0).r; }
void main() {
  int k = int(uint(gl_InstanceID) + typeshade_first_instance);
  gl_Position = vec4(q.x + float(k), q.y, 0.0, 1.0);
  c = vec4(word(4 * k), word(4 * k + 1), word(4 * k + 2), word(4 * k + 3));
}
`,
        fragment: `#version 300 es
precision highp float;
flat in vec4 c;
layout(location = 0) out vec4 o;
void main() { o = c; }
`,
        shade: `"use typeshade";
declare const colours: storage<array<vec4>>;
interface Out {
  p: builtin<"position">;
  c: location<0, vec4, { interpolate: "flat" }>;
}
@vertex export function vs(q: location<0, vec2>, k: builtin<"instance_index">): Out {
  return { p: vec4(q.x + f32(k), q.y, 0., 1.), c: colours[k] };
}
@fragment export function fs(c: location<0, vec4, { interpolate: "flat" }>): vec4 {
  return c;
}
`,
      },
      [
        {
          binding: 0,
          visibility: STAGE.vertex,
          name: 'colours',
          label: 'colours',
          buffer: { type: 'read-only-storage' },
        },
      ],
      { buffers: XY_BUFFERS },
    );
    const colours = [0.2, 0.4, 0.6, 1, 1, 0.8, 0, 0.2];
    const storage = device.createBuffer({
      size: 32,
      usage: ['storage', 'copy-dst'],
      elem: 'f32',
    });
    device.writeBuffer(storage, 0, new Float32Array(colours));
    const top = vertexBuffer(device, [-1, 0, 0, 0, 0, 1, -1, 1]);
    const bottom = vertexBuffer(device, [-1, -1, 0, -1, 0, 0, -1, -1, 0, 0, -1, 0]);
    const indices = indexBuffer(device, [0, 1, 2, 0, 2, 3]);
    const got = await renderFrame(device, { size: [8, 4], clear: [0, 0, 0, 0] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind(device, layout, { buffer: storage }));
      pass.setVertexBuffer(0, top);
      pass.setIndexBuffer(indices, 'uint16');
      pass.drawIndexed(6, 1, 0, 0, 1);
      pass.setVertexBuffer(0, bottom);
      pass.draw(6, 1, 0, 1);
    });
    const want = image(8, 4, (x) => (x < 4 ? [0, 0, 0, 0] : colours.slice(4).map(unorm8)));
    return { got, want };
  },
};
