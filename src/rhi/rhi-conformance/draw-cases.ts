import { STAGE } from '../rhi.js';
import {
  FULL_SCREEN_WGSL,
  FULL_SCREEN_SHADE,
  FULL_SCREEN_GLSL,
  pipelineOf,
  target,
  uniform,
  image,
  unorm8,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
} from './helpers.js';
import type { ConformanceCase } from './types.js';

export const DRAW_CASES: readonly ConformanceCase[] = [
  {
    name: 'a pass that clears its target and draws nothing',
    covers: ['createView', 'beginRenderPass', 'end'],
    async run(device) {
      const t = target(device, 4, 4);
      const encoder = device.createCommandEncoder();
      encoder
        .beginRenderPass({
          colorAttachments: [
            {
              view: device.createView(t),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: [0.2, 0.4, 0.6, 1],
            },
          ],
        })
        .end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      return { got, want: image(4, 4, () => [51, 102, 153, 255]) };
    },
  },
  {
    name: 'a full-screen triangle that reads a uniform buffer',
    covers: [
      'createBindGroupLayout',
      'createShaderModule',
      'createRenderPipeline',
      'createBindGroup',
      'setPipeline',
      'setBindGroup',
      'draw',
    ],
    async run(device) {
      const t = target(device, 8, 8);
      const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY]);
      const colour = [0.2, 0.6, 1, 0.4];
      const u = uniform(device, colour);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: device.createView(t),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 1],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: u } }]),
      );
      pass.draw(3);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      return { got, want: image(8, 8, () => colour.map(unorm8)) };
    },
  },
  {
    name: 'the framebuffer position: row 0 at the top, as WebGPU draws it',
    covers: ['draw'],
    async run(device) {
      const t = target(device, 6, 5);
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
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: device.createView(t),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, device.createBindGroup(layout, []));
      pass.draw(3);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      return { got, want: image(6, 5, (x, y) => [x, y, 0, 255]) };
    },
  },
  {
    name: 'an indexed, instanced quad from a vertex buffer, coloured from a storage buffer',
    covers: ['setVertexBuffer', 'setIndexBuffer', 'drawIndexed'],
    async run(device) {
      const t = target(device, 8, 4);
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
layout(location = 0) in vec2 q;
flat out vec4 c;
float word(int i) { return texelFetch(colours, ivec2(i % 2048, i / 2048), 0).r; }
void main() {
  int k = gl_InstanceID;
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
        {
          buffers: [
            { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
          ],
        },
      );
      const colours = [0.2, 0.4, 0.6, 1, 1, 0.8, 0, 0.2];
      const storage = device.createBuffer({
        size: 32,
        usage: ['storage', 'copy-dst'],
        elem: 'f32',
      });
      device.writeBuffer(storage, 0, new Float32Array(colours));
      const vertices = device.createBuffer({ size: 32, usage: ['vertex', 'copy-dst'] });
      device.writeBuffer(vertices, 0, new Float32Array([-1, 0, 0, 0, 0, 1, -1, 1]));
      const indices = device.createBuffer({ size: 12, usage: ['index', 'copy-dst'] });
      device.writeBuffer(indices, 0, new Uint16Array([0, 1, 2, 0, 2, 3]));
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: device.createView(t),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: storage } }]),
      );
      pass.setVertexBuffer(0, vertices);
      pass.setIndexBuffer(indices, 'uint16');
      pass.drawIndexed(6, 2);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      const want = image(8, 4, (x, y) =>
        y >= 2 ? [0, 0, 0, 0] : (x < 4 ? colours.slice(0, 4) : colours.slice(4)).map(unorm8),
      );
      return { got, want };
    },
  },
  {
    name: 'a texture sampled nearest, its row 0 at the top',
    covers: ['createSampler'],
    refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
    async run(device) {
      const texels = [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 255];
      const tex = device.createTexture({
        size: [2, 2, 1],
        format: 'rgba8unorm',
        usage: ['sampled', 'copy-dst'],
      });
      device.writeTexture(tex, new Uint8Array(texels), 8, 2, 2);
      const sampler = device.createSampler({
        magFilter: 'nearest',
        minFilter: 'nearest',
        mipmapFilter: 'nearest',
        addressModeU: 'clamp-to-edge',
        addressModeV: 'clamp-to-edge',
        addressModeW: 'clamp-to-edge',
      });
      const t = target(device, 4, 4);
      const { pipeline, layout } = await pipelineOf(
        device,
        {
          wgsl: `@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
${FULL_SCREEN_WGSL}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return textureSample(tex, smp, p.xy / 4.0);
}`,
          vertex: FULL_SCREEN_GLSL,
          fragment: `#version 300 es
precision highp float;
uniform highp sampler2D tex;
layout(location = 0) out vec4 o;
void main() { o = texture(tex, gl_FragCoord.xy / 4.0); }
`,
          shade: `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
${FULL_SCREEN_SHADE}
@fragment export function fs(p: builtin<"position">): vec4 {
  return textureSample(tex, smp, p.xy / 4.);
}
`,
        },
        [
          {
            binding: 0,
            visibility: STAGE.fragment,
            name: 'tex',
            label: 'tex',
            samplerBinding: 1,
            texture: { sampleType: 'float', viewDimension: '2d', multisampled: false },
          },
          { binding: 1, visibility: STAGE.fragment, label: 'smp', sampler: { type: 'filtering' } },
        ],
      );
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: device.createView(t),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(layout, [
          { binding: 0, resource: { view: device.createView(tex) } },
          { binding: 1, resource: { sampler } },
        ]),
      );
      pass.draw(3);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      const want = image(4, 4, (x, y) => {
        const i = ((y >> 1) * 2 + (x >> 1)) * 4;
        return texels.slice(i, i + 4);
      });
      return { got, want };
    },
  },
];
