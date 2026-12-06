import { STAGE, type RhiBindLayoutEntry, type RhiDevice, type RhiTexture } from '../rhi.js';

export const FULL_SCREEN_WGSL = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FULL_SCREEN_SHADE = `@vertex export function vs(i: builtin<"vertex_index">): builtin<"position"> {
  const p = vec2(f32((i << u32(1)) & u32(2)), f32(i & u32(2)));
  return vec4(p * 2. - vec2(1., 1.), 0., 1.);
}`;

export const FULL_SCREEN_GLSL = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

interface Programs {
  readonly wgsl: string;
  readonly vertex: string;
  readonly fragment: string;
  readonly shade: string;
}

const programOf = (device: RhiDevice, programs: Programs): string =>
  device.caps.shaderLanguage === 'glsl-es300'
    ? programs.vertex
    : device.caps.shaderLanguage === 'cpu'
      ? programs.shade
      : programs.wgsl;

export async function pipelineOf(
  device: RhiDevice,
  programs: Programs,
  entries: readonly RhiBindLayoutEntry[],
  extra: {
    readonly buffers?: Parameters<RhiDevice['createRenderPipeline']>[0]['vertex']['buffers'];
    readonly depth?: boolean;
    readonly blend?: object;
    readonly writeMask?: number;
    readonly cullMode?: 'none' | 'front' | 'back';
    readonly topology?: string;
    readonly stencil?: {
      readonly compare: 'always' | 'equal';
      readonly passOp: 'keep' | 'replace';
    };
  } = {},
): Promise<{
  pipeline: Awaited<ReturnType<RhiDevice['createRenderPipeline']>>;
  layout: ReturnType<RhiDevice['createBindGroupLayout']>;
}> {
  const glsl = device.caps.shaderLanguage === 'glsl-es300';
  const layout = device.createBindGroupLayout(entries);
  const module = device.createShaderModule(programOf(device, programs));
  const pipeline = await device.createRenderPipeline({
    label: 'a conformance pipeline',
    layouts: [layout],
    module,
    vertex: { entryPoint: 'vs', buffers: extra.buffers ?? [] },
    fragment: {
      entryPoint: 'fs',
      targets: [
        {
          format: 'rgba8unorm',
          ...(extra.blend !== undefined ? { blend: extra.blend } : {}),
          ...(extra.writeMask !== undefined ? { writeMask: extra.writeMask } : {}),
        },
      ],
      ...(glsl ? { module: device.createShaderModule(programs.fragment) } : {}),
    },
    primitive: {
      topology: extra.topology ?? 'triangle-list',
      cullMode: extra.cullMode ?? 'none',
      frontFace: 'ccw',
    },
    ...(extra.depth === true
      ? {
          depthStencil: {
            format: 'depth24plus',
            compare: 'less',
            write: true,
            bias: { constant: 0, slopeScale: 0, clamp: 0 },
          },
        }
      : {}),
    ...(extra.stencil !== undefined
      ? {
          depthStencil: {
            format: 'depth24plus-stencil8',
            compare: 'always',
            write: false,
            bias: { constant: 0, slopeScale: 0, clamp: 0 },
            stencil: {
              front: { ...extra.stencil, failOp: 'keep', depthFailOp: 'keep' },
              back: { ...extra.stencil, failOp: 'keep', depthFailOp: 'keep' },
              readMask: 0xff,
              writeMask: 0xff,
            },
          },
        }
      : {}),
    multisample: { count: 1, mask: 0xffffffff },
  });
  return { pipeline, layout };
}

export const target = (device: RhiDevice, w: number, h: number): RhiTexture =>
  device.createTexture({
    size: [w, h, 1],
    format: 'rgba8unorm',
    usage: ['render', 'sampled', 'copy-src', 'copy-dst'],
  });

export function uniform(device: RhiDevice, floats: readonly number[]) {
  const b = device.createBuffer({ size: floats.length * 4, usage: ['uniform', 'copy-dst'] });
  device.writeBuffer(b, 0, new Float32Array(floats));
  return b;
}

export function image(
  w: number,
  h: number,
  texel: (x: number, y: number) => readonly number[],
): number[] {
  const out: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push(...texel(x, y));
  return out;
}

export const unorm8 = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);

export const UNIFORM_COLOUR: Programs = {
  wgsl: `struct U { c: vec4f }
@group(0) @binding(0) var<uniform> u: U;
${FULL_SCREEN_WGSL}
@fragment fn fs() -> @location(0) vec4f { return u.c; }`,
  vertex: FULL_SCREEN_GLSL,
  fragment: `#version 300 es
precision highp float;
layout(std140) uniform U { vec4 c; } u;
layout(location = 0) out vec4 o;
void main() { o = u.c; }
`,
  shade: `"use typeshade";
class U {
  c: vec4;
}
declare const u: uniform<U>;
${FULL_SCREEN_SHADE}
@fragment export function fs(): vec4 {
  return u.c;
}
`,
};

export const UNIFORM_ENTRY: RhiBindLayoutEntry = {
  binding: 0,
  visibility: STAGE.vertex | STAGE.fragment,
  name: 'U',
  label: 'U',
  buffer: { type: 'uniform' },
};

export const VERTEX_Q: Programs = {
  wgsl: `struct U { c: vec4f }
@group(0) @binding(0) var<uniform> u: U;
@vertex fn vs(@location(0) q: vec2f) -> @builtin(position) vec4f { return vec4f(q, 0.0, 1.0); }
@fragment fn fs() -> @location(0) vec4f { return u.c; }`,
  vertex: `#version 300 es
layout(location = 0) in vec2 q;
void main() { gl_Position = vec4(q, 0.0, 1.0); }
`,
  fragment: UNIFORM_COLOUR.fragment,
  shade: `"use typeshade";
class U {
  c: vec4;
}
declare const u: uniform<U>;
@vertex export function vs(q: location<0, vec2>): builtin<"position"> {
  return vec4(q, 0., 1.);
}
@fragment export function fs(): vec4 {
  return u.c;
}
`,
};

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
  const t = target(device, 8, 8);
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
  const vertices = device.createBuffer({ size: 84, usage: ['vertex', 'copy-dst'] });
  device.writeBuffer(vertices, 0, new Float32Array(data));
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      { view: device.createView(t), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
    ],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, device.createBindGroup(layout, []));
  pass.setVertexBuffer(0, vertices);
  pass.draw(3);
  pass.end();
  await device.submit([encoder]);
  return [...(await device.readTexture(t, 4))];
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

export async function flatQuadFrame(
  device: RhiDevice,
  indices?: readonly number[],
): Promise<number[]> {
  const ndc = [
    [-1, -1],
    [1.125, -1],
    [-1, 1.125],
    [1.125, 1.125],
  ] as const;
  const t = target(device, 8, 8);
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
  const vertices = device.createBuffer({ size: 112, usage: ['vertex', 'copy-dst'] });
  device.writeBuffer(vertices, 0, new Float32Array(data));
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      { view: device.createView(t), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
    ],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, device.createBindGroup(layout, []));
  pass.setVertexBuffer(0, vertices);
  if (indices === undefined) pass.draw(4);
  else {
    const buffer = device.createBuffer({ size: indices.length * 2, usage: ['index', 'copy-dst'] });
    device.writeBuffer(buffer, 0, new Uint16Array(indices));
    pass.setIndexBuffer(buffer, 'uint16');
    pass.drawIndexed(indices.length);
  }
  pass.end();
  await device.submit([encoder]);
  return [...(await device.readTexture(t, 4))];
}

export const flatQuadImage = (below: number, above: number): number[] =>
  image(8, 8, (x, y) => [
    unorm8(NUMBERS[0]),
    unorm8(NUMBERS[1]),
    unorm8(x - y < 0.5 ? below : above),
    255,
  ]);
