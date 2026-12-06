import type { RhiBuffer, RhiDevice, RhiRenderPass } from '../rhi.js';
import {
  pipelineOf,
  renderFrame,
  bind,
  vertexBuffer,
  image,
  uniform,
  indexBuffer,
  unorm8,
  UNIFORM_ENTRY,
  VERTEX_Q,
  XY_BUFFERS,
  type Programs,
} from './helpers.js';
import type { ConformanceCase } from './types.js';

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
const FLAT = [0.6, 0.2, 1] as const;
const SAME = [0.6, 0.6, 0.6] as const;

async function interpolatedFrame(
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

function interpolatedTexel(w: readonly number[], x: number, y: number): number[] {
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

const QUAD_FLAT = [0.6, 0.2, 1, 0.4] as const;

async function flatQuadFrame(device: RhiDevice, indices?: readonly number[]): Promise<number[]> {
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
    ...(indices === undefined ? { topology: 'triangle-strip' } : {}),
  });
  const data = ndc.flatMap(([x, y], i) => [x, y, 0.25, 1, NUMBERS[0], NUMBERS[1], QUAD_FLAT[i]!]);
  const vertices = vertexBuffer(device, data);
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

const flatQuadImage = (below: number, above: number): number[] =>
  image(8, 8, (x, y) => [
    unorm8(NUMBERS[0]),
    unorm8(NUMBERS[1]),
    unorm8(x - y < 0.5 ? below : above),
    255,
  ]);

export const INTERPOLATION_CASES: readonly ConformanceCase[] = [
  {
    name: 'interpolation: perspective-correct, and linear in screen space',
    covers: ['draw'],
    async run(device) {
      const w = [1, 2, 4] as const;
      const got = await interpolatedFrame(device, w, () => 0.25);
      return { got, want: image(8, 8, (x, y) => interpolatedTexel(w, x, y)) };
    },
  },
  {
    name: "interpolation: flat, from the first vertex of the triangle (WebGPU's provoking vertex)",
    covers: ['draw'],
    async run(device) {
      const w = [1, 2, 4] as const;
      const got = await interpolatedFrame(device, w, () => 0.25, FLAT);
      return { got, want: image(8, 8, (x, y) => interpolatedTexel(w, x, y)) };
    },
  },
  {
    name: 'interpolation: flat on an indexed list, from the first index of each triangle',
    covers: ['drawIndexed'],
    async run(device) {
      const got = await flatQuadFrame(device, [0, 1, 2, 2, 1, 3]);
      return { got, want: flatQuadImage(QUAD_FLAT[0], QUAD_FLAT[2]) };
    },
  },
  {
    name: 'interpolation: flat on a triangle strip, from the first vertex of each triangle',
    covers: ['draw'],
    refusedOnCpu: 'topology',
    async run(device) {
      const got = await flatQuadFrame(device);
      return { got, want: flatQuadImage(QUAD_FLAT[0], QUAD_FLAT[1]) };
    },
  },
  {
    name: 'clipping: a triangle cut by the near and the far plane keeps the values between them',
    covers: ['draw'],
    async run(device) {
      const w = [1, 2, 1] as const;
      const got = await interpolatedFrame(device, w, (y) => 0.5 - y);
      const want = image(8, 8, (x, y) =>
        y >= 2 && y < 6 ? interpolatedTexel(w, x, y) : [0, 0, 0, 255],
      );
      return { got, want };
    },
  },
  {
    name: 'the fill rule: two triangles that share an edge through pixel centres cover each once',
    covers: ['draw'],
    async run(device) {
      const { pipeline, layout } = await pipelineOf(device, VERTEX_Q, [UNIFORM_ENTRY], {
        buffers: XY_BUFFERS,
      });
      const fb = [0.5, 0.5, 2.5, 0.5, 0.5, 2.5, 2.5, 0.5, 2.5, 2.5, 0.5, 2.5];
      const ndc = fb.map((v, i) => (i % 2 === 0 ? v / 2 - 1 : 1 - v / 2));
      const first = vertexBuffer(device, ndc);
      const second = vertexBuffer(device, ndc.slice(6));
      const red = uniform(device, [1, 0, 0, 1]);
      const green = uniform(device, [0, 1, 0, 1]);
      const half = (vertices: RhiBuffer, colour: RhiBuffer) => (pass: RhiRenderPass) => {
        pass.setPipeline(pipeline);
        pass.setVertexBuffer(0, vertices);
        pass.setBindGroup(0, bind(device, layout, { buffer: colour }));
        pass.draw(3);
      };
      const got = await renderFrame(
        device,
        { size: [4, 4], clear: [0, 0, 0, 1] },
        half(first, red),
        half(second, green),
      );
      const reds = new Set(['0,0', '1,0', '0,1']);
      const want = image(4, 4, (x, y) =>
        reds.has(`${x},${y}`)
          ? [255, 0, 0, 255]
          : x === 1 && y === 1
            ? [0, 255, 0, 255]
            : [0, 0, 0, 255],
      );
      return { got, want };
    },
  },
  {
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
  },
];
