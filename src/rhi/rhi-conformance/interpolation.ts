import type { RhiDevice, RhiRenderPass } from '../rhi.js';
import {
  type Programs,
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  indexBuffer,
  image,
  unorm8,
} from './helpers.js';

const INTERPOLATED: Programs = {
  wgsl: `struct V {
  @builtin(position) p: vec4f,
  @location(0) a: f32,
  @location(1) @interpolate(linear) b: f32,
  @location(2) @interpolate(flat) f: f32,
}
@vertex fn vs(@location(0) p: vec4f, @location(1) v: vec3f) -> V { return V(p, v.x, v.y, v.z); }
@fragment fn fs(i: V) -> @location(0) vec4f { return vec4f(i.a, i.b, i.f, 1.0); }`,
  vertex: `#version 300 es
layout(location = 0) in vec4 p;
layout(location = 1) in vec3 v;
out float a;
out float bq;
out float bw;
flat out float f;
void main() { gl_Position = p; a = v.x; bq = v.y * p.w; bw = p.w; f = v.z; }
`,
  fragment: `#version 300 es
precision highp float;
in float a;
in float bq;
in float bw;
flat in float f;
layout(location = 0) out vec4 o;
void main() { o = vec4(a, bq / bw, f, 1.0); }
`,
  shade: `"use typeshade";
interface V {
  p: builtin<"position">;
  a: location<0, f32>;
  b: location<1, f32, { interpolate: "linear" }>;
  f: location<2, f32, { interpolate: "flat" }>;
}
@vertex export function vs(p: location<0, vec4>, v: location<1, vec3>): V {
  return { p: p, a: v.x, b: v.y, f: v.z };
}
@fragment export function fs(i: V): vec4 {
  return vec4(i.a, i.b, i.f, 1.);
}
`,
};

const NUMBERS = [0.8671875, 0.42578125, 0.01953125] as const;

export const FLAT = [0.6, 0.2, 1] as const;

const SAME = [0.6, 0.6, 0.6] as const;

export async function interpolatedFrame(
  device: RhiDevice,
  w: readonly [number, number, number],
  z: (y: number) => number,
  flat: readonly [number, number, number] = SAME,
): Promise<number[]> {
  const ndc = [
    [-1, -1],
    [3, -1],
    [-1, 3],
  ] as const;
  const { pipeline, layout } = await pipelineOf(device, INTERPOLATED, [], {
    buffers: [
      {
        arrayStride: 28,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x4' },
          { shaderLocation: 1, offset: 16, format: 'float32x3' },
        ],
      },
    ],
  });
  const data = ndc.flatMap(([x, y], i) => [
    x * w[i]!,
    y * w[i]!,
    z(y) * w[i]!,
    w[i]!,
    NUMBERS[i]!,
    NUMBERS[i]!,
    flat[i]!,
  ]);
  const vertices = vertexBuffer(device, data);
  return renderFrame(device, { size: [8, 8], clear: [0, 0, 0, 1] }, (pass) => {
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind(device, layout));
    pass.setVertexBuffer(0, vertices);
    pass.draw(3);
  });
}

export function interpolatedTexel(w: readonly number[], x: number, y: number): number[] {
  const nx = (x + 0.5) / 4 - 1;
  const ny = 1 - (y + 0.5) / 4;
  const l = [0, (nx + 1) / 4, (ny + 1) / 4];
  l[0] = 1 - l[1]! - l[2]!;
  const perspective =
    l.reduce((s, li, i) => s + (li * NUMBERS[i]!) / w[i]!, 0) /
    l.reduce((s, li, i) => s + li / w[i]!, 0);
  const linear = l.reduce((s, li, i) => s + li * NUMBERS[i]!, 0);
  return [unorm8(perspective), unorm8(linear), unorm8(SAME[0]), 255];
}

export const QUAD_FLAT = [0.6, 0.2, 1, 0.4] as const;

async function flatQuadParts(device: RhiDevice, indexed: boolean) {
  const ndc = [
    [-1, -1],
    [1.125, -1],
    [-1, 1.125],
    [1.125, 1.125],
  ] as const;
  const { pipeline, layout } = await pipelineOf(device, INTERPOLATED, [], {
    buffers: [
      {
        arrayStride: 28,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x4' },
          { shaderLocation: 1, offset: 16, format: 'float32x3' },
        ],
      },
    ],
    ...(indexed ? {} : { topology: 'triangle-strip' }),
  });
  const data = ndc.flatMap(([x, y], i) => [x, y, 0.25, 1, NUMBERS[0], NUMBERS[1], QUAD_FLAT[i]!]);
  return { pipeline, layout, vertices: vertexBuffer(device, data) };
}

export async function flatQuadFrame(
  device: RhiDevice,
  indices?: readonly number[],
): Promise<number[]> {
  const { pipeline, layout, vertices } = await flatQuadParts(device, indices !== undefined);
  const index = indices === undefined ? undefined : indexBuffer(device, indices);
  return renderFrame(device, { size: [8, 8], clear: [0, 0, 0, 1] }, (pass) => {
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind(device, layout));
    pass.setVertexBuffer(0, vertices);
    if (index === undefined) pass.draw(4);
    else {
      pass.setIndexBuffer(index, 'uint16');
      pass.drawIndexed(indices!.length);
    }
  });
}

export async function flatQuadCopiedFrames(
  device: RhiDevice,
  first: readonly number[],
  second: readonly number[],
): Promise<number[]> {
  const { pipeline, layout, vertices } = await flatQuadParts(device, true);
  const index = indexBuffer(device, first);
  const source = device.createBuffer({ size: second.length * 2, usage: ['copy-src', 'copy-dst'] });
  device.writeBuffer(source, 0, new Uint16Array(second));
  const draw = (pass: RhiRenderPass): void => {
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bind(device, layout));
    pass.setVertexBuffer(0, vertices);
    pass.setIndexBuffer(index, 'uint16');
    pass.drawIndexed(first.length);
  };
  const frame = { size: [8, 8], clear: [0, 0, 0, 1] } as const;
  const before = await renderFrame(device, frame, draw);
  const encoder = device.createCommandEncoder();
  encoder.copyBufferToBuffer(source, 0, index, 0, second.length * 2);
  await device.submit([encoder]);
  return [...before, ...(await renderFrame(device, frame, draw))];
}

export const flatQuadImage = (below: number, above: number): number[] =>
  image(8, 8, (x, y) => [
    unorm8(NUMBERS[0]),
    unorm8(NUMBERS[1]),
    unorm8(x - y < 0.5 ? below : above),
    255,
  ]);
