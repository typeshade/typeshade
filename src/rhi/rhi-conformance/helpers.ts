import {
  STAGE,
  type RhiBindLayoutEntry,
  type RhiBindResource,
  type RhiBuffer,
  type RhiDevice,
  type RhiRenderPass,
  type RhiTexture,
} from '../rhi.js';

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

export interface Programs {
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
    readonly bias?: {
      readonly constant: number;
      readonly slopeScale: number;
      readonly clamp: number;
    };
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
            bias: extra.bias ?? { constant: 0, slopeScale: 0, clamp: 0 },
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

export interface Frame {
  readonly size: readonly [number, number];
  readonly clear: readonly [number, number, number, number];
  readonly depth?: 'depth24plus' | 'depth24plus-stencil8';
}

export async function renderFrame(
  device: RhiDevice,
  frame: Frame,
  ...record: readonly ((pass: RhiRenderPass) => void)[]
): Promise<number[]> {
  const [w, h] = frame.size;
  const t = target(device, w, h);
  const depth =
    frame.depth === undefined
      ? undefined
      : device.createTexture({ size: [w, h, 1], format: frame.depth, usage: ['render'] });
  const encoder = device.createCommandEncoder();
  record.forEach((draw, i) => {
    const loadOp = i === 0 ? 'clear' : 'load';
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        { view: device.createView(t), loadOp, storeOp: 'store', clearValue: [...frame.clear] },
      ],
      ...(depth === undefined
        ? {}
        : {
            depthStencilAttachment: {
              view: device.createView(depth),
              depthLoadOp: loadOp,
              depthStoreOp: 'store',
              depthClearValue: 1,
              ...(frame.depth === 'depth24plus-stencil8'
                ? { stencilLoadOp: loadOp, stencilStoreOp: 'store', stencilClearValue: 0 }
                : {}),
            },
          }),
    });
    draw(pass);
    pass.end();
  });
  await device.submit([encoder]);
  return [...(await device.readTexture(t, 4))];
}

export const bind = (
  device: RhiDevice,
  layout: ReturnType<RhiDevice['createBindGroupLayout']>,
  ...resources: readonly RhiBindResource[]
) =>
  device.createBindGroup(
    layout,
    resources.map((resource, binding) => ({ binding, resource })),
  );

export function vertexBuffer(device: RhiDevice, floats: readonly number[]): RhiBuffer {
  const b = device.createBuffer({ size: floats.length * 4, usage: ['vertex', 'copy-dst'] });
  device.writeBuffer(b, 0, new Float32Array(floats));
  return b;
}

export function indexBuffer(device: RhiDevice, indices: readonly number[]): RhiBuffer {
  const b = device.createBuffer({ size: indices.length * 2, usage: ['index', 'copy-dst'] });
  device.writeBuffer(b, 0, new Uint16Array(indices));
  return b;
}

export const XY_BUFFERS: Parameters<RhiDevice['createRenderPipeline']>[0]['vertex']['buffers'] = [
  { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
];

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

export const Z_COLOUR: Programs = {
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
