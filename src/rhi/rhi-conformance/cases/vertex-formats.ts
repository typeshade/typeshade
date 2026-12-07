import type { Programs } from '../helpers.js';
import { pipelineOf, renderFrame, image } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

const FORMATS = [
  ['unorm8x4', 0],
  ['sint16x2', 4],
  ['snorm16x2', 8],
  ['uint8x4', 12],
  ['uint16x2', 16],
  ['float16x2', 20],
] as const;

const STRIDE = 24;

const FORMAT_PROGRAMS: Programs = {
  wgsl: `struct Out { @builtin(position) p: vec4f, @location(0) @interpolate(flat) k: vec4f }
@vertex fn vs(@builtin(vertex_index) i: u32, @location(0) a: vec4f, @location(1) b: vec2i, @location(2) c: vec2f, @location(3) d: vec4u, @location(4) e: vec2u, @location(5) f: vec2f) -> Out {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  let r = select(0.0, 1.0, abs(a.x - 0.2) < 0.01 && abs(a.w - 0.8) < 0.01 && abs(c.x - 1.0) < 0.01 && abs(c.y + 1.0) < 0.01);
  let g = select(0.0, 1.0, b.x == -3 && b.y == 5 && d.x == 1u && d.w == 4u);
  let u = select(0.0, 1.0, e.x == 1000u && e.y == 2u && abs(f.x - 0.5) < 0.01 && abs(f.y - 0.25) < 0.01);
  return Out(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec4f(r, g, u, 1.0));
}
@fragment fn fs(@location(0) @interpolate(flat) k: vec4f) -> @location(0) vec4f { return k; }`,
  vertex: `#version 300 es
layout(location = 0) in vec4 a;
layout(location = 1) in ivec2 b;
layout(location = 2) in vec2 c;
layout(location = 3) in uvec4 d;
layout(location = 4) in uvec2 e;
layout(location = 5) in vec2 f;
flat out vec4 k;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  float r = (abs(a.x - 0.2) < 0.01 && abs(a.w - 0.8) < 0.01 && abs(c.x - 1.0) < 0.01 && abs(c.y + 1.0) < 0.01) ? 1.0 : 0.0;
  float g = (b.x == -3 && b.y == 5 && d.x == 1u && d.w == 4u) ? 1.0 : 0.0;
  float u = (e.x == 1000u && e.y == 2u && abs(f.x - 0.5) < 0.01 && abs(f.y - 0.25) < 0.01) ? 1.0 : 0.0;
  k = vec4(r, g, u, 1.0);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`,
  fragment: `#version 300 es
precision highp float;
flat in vec4 k;
layout(location = 0) out vec4 o;
void main() { o = k; }
`,
  shade: `"use typeshade";
interface Out {
  p: builtin<"position">;
  k: location<0, vec4, { interpolate: "flat" }>;
}
@vertex export function vs(
  i: builtin<"vertex_index">,
  a: location<0, vec4>,
  b: location<1, vec2i>,
  c: location<2, vec2>,
  d: location<3, vec4u>,
  e: location<4, vec2u>,
  f: location<5, vec2>,
): Out {
  const p = vec2(f32((i << u32(1)) & u32(2)), f32(i & u32(2)));
  const r = abs(a.x - 0.2) < 0.01 && abs(a.w - 0.8) < 0.01 && abs(c.x - 1.) < 0.01 && abs(c.y + 1.) < 0.01 ? 1. : 0.;
  const g = b.x === i32(-3) && b.y === i32(5) && d.x === u32(1) && d.w === u32(4) ? 1. : 0.;
  const u = e.x === u32(1000) && e.y === u32(2) && abs(f.x - 0.5) < 0.01 && abs(f.y - 0.25) < 0.01 ? 1. : 0.;
  return { p: vec4(p * 2. - vec2(1., 1.), 0., 1.), k: vec4(r, g, u, 1.) };
}
@fragment export function fs(k: location<0, vec4, { interpolate: "flat" }>): vec4 {
  return k;
}
`,
};

function vertexBytes(): ArrayBuffer {
  const bytes = new ArrayBuffer(STRIDE * 3);
  const view = new DataView(bytes);
  for (let v = 0; v < 3; v++) {
    const at = v * STRIDE;
    [51, 102, 153, 204].forEach((x, k) => view.setUint8(at + k, x));
    view.setInt16(at + 4, -3, true);
    view.setInt16(at + 6, 5, true);
    view.setInt16(at + 8, 32767, true);
    view.setInt16(at + 10, -32767, true);
    [1, 2, 3, 4].forEach((x, k) => view.setUint8(at + 12 + k, x));
    view.setUint16(at + 16, 1000, true);
    view.setUint16(at + 18, 2, true);
    view.setUint16(at + 20, 0x3800, true);
    view.setUint16(at + 22, 0x3400, true);
  }
  return bytes;
}

export const vertexFormats: ConformanceCase = {
  name: 'vertex formats of 8, 16 and half-float components: unorm8x4, sint16x2, snorm16x2, uint8x4, uint16x2, float16x2',
  covers: ['setVertexBuffer', 'createRenderPipeline'],
  async run(device) {
    const { pipeline } = await pipelineOf(device, FORMAT_PROGRAMS, [], {
      buffers: [
        {
          arrayStride: STRIDE,
          attributes: FORMATS.map(([format, offset], shaderLocation) => ({
            shaderLocation,
            offset,
            format,
          })),
        },
      ],
    });
    const buffer = device.createBuffer({ size: STRIDE * 3, usage: ['vertex', 'copy-dst'] });
    device.writeBuffer(buffer, 0, vertexBytes());
    const got = await renderFrame(device, { size: [2, 2], clear: [0, 0, 0, 0] }, (pass) => {
      pass.setPipeline(pipeline);
      pass.setVertexBuffer(0, buffer);
      pass.draw(3);
    });
    return { got, want: image(2, 2, () => [255, 255, 255, 255]) };
  },
};
