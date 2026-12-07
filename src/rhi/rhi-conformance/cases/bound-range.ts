import { STAGE } from '../../rhi.js';
import type { RhiDevice } from '../../rhi.js';
import { pipelineOf, renderFrame, bind, image } from '../helpers.js';
import type { Programs } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

const LENGTH_OVER_FIVE: Programs = {
  wgsl: `@group(0) @binding(0) var<storage, read> d: array<f32>;
struct Out { @builtin(position) p: vec4f, @location(0) @interpolate(flat) c: vec4f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Out(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec4f(f32(arrayLength(&d)) / 5.0, 0.0, 0.0, 1.0));
}
@fragment fn fs(@location(0) @interpolate(flat) c: vec4f) -> @location(0) vec4f { return c; }`,
  vertex: `#version 300 es
uniform highp sampler2D d;
flat out vec4 c;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  ivec2 s = textureSize(d, 0);
  c = vec4(float(s.x * s.y) / 5.0, 0.0, 0.0, 1.0);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`,
  fragment: `#version 300 es
precision highp float;
flat in vec4 c;
layout(location = 0) out vec4 o;
void main() { o = c; }
`,
  shade: `"use typeshade";
declare const d: storage<array<f32>>;
interface Out {
  p: builtin<"position">;
  c: location<0, vec4, { interpolate: "flat" }>;
}
@vertex export function vs(i: builtin<"vertex_index">): Out {
  const p = vec2(f32((i << u32(1)) & u32(2)), f32(i & u32(2)));
  return { p: vec4(p * 2. - vec2(1., 1.), 0., 1.), c: vec4(f32(d.length) / 5., 0., 0., 1.) };
}
@fragment export function fs(c: location<0, vec4, { interpolate: "flat" }>): vec4 {
  return c;
}
`,
};

async function lengthFrame(device: RhiDevice, size: number | undefined): Promise<number[]> {
  const { pipeline, layout } = await pipelineOf(
    device,
    LENGTH_OVER_FIVE,
    [
      {
        binding: 0,
        visibility: STAGE.vertex,
        name: 'd',
        label: 'd',
        buffer: { type: 'read-only-storage' },
      },
    ],
    {},
  );
  const data = device.createBuffer({ size: 32, usage: ['storage', 'copy-dst'], elem: 'f32' });
  device.writeBuffer(data, 0, new Float32Array(8));
  return renderFrame(device, { size: [2, 2], clear: [0, 0, 0, 0] }, (pass) => {
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      bind(device, layout, size === undefined ? { buffer: data } : { buffer: data, size }),
    );
    pass.draw(3);
  });
}

export const boundRange: ConformanceCase = {
  name: 'a storage binding with a size: the program sees the first size bytes of the buffer',
  covers: ['createBindGroup'],
  async run(device) {
    const got: number[] = [];
    for (const size of [16, 12, undefined]) got.push(...(await lengthFrame(device, size)));
    const want = [204, 153, 255].flatMap((r) => image(2, 2, () => [r, 0, 0, 255]));
    return { got, want };
  },
};
