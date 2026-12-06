import {
  pipelineOf,
  target,
  uniform,
  image,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
  VERTEX_Q,
} from './helpers.js';
import type { ConformanceCase } from './types.js';

export const RASTER_CASES: readonly ConformanceCase[] = [
  {
    name: 'a depth test: depth 0 to 1, less, written; the nearest of three triangles stays',
    covers: ['beginRenderPass'],
    refusedOnCpu: 'a depth or stencil test',
    async run(device) {
      const t = target(device, 4, 4);
      const depth = device.createTexture({
        size: [4, 4, 1],
        format: 'depth24plus',
        usage: ['render'],
      });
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
        depthStencilAttachment: {
          view: device.createView(depth),
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
          depthClearValue: 1,
        },
      });
      pass.setPipeline(pipeline);
      for (const [r, g, b, a, z] of draws) {
        const u = uniform(device, [r!, g!, b!, a!, z!, 0, 0, 0]);
        pass.setBindGroup(
          0,
          device.createBindGroup(layout, [{ binding: 0, resource: { buffer: u } }]),
        );
        pass.draw(3);
      }
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      return { got, want: image(4, 4, () => [0, 255, 0, 255]) };
    },
  },
  {
    name: 'a viewport and a scissor, in framebuffer coordinates with y down',
    covers: ['setViewport', 'setScissorRect'],
    async run(device) {
      const t = target(device, 8, 8);
      const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY]);
      const u = uniform(device, [1, 1, 1, 1]);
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
      pass.setViewport(0, 0, 4, 4, 0, 1);
      pass.setScissorRect(0, 1, 2, 7);
      pass.draw(3);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      const want = image(8, 8, (x, y) =>
        x < 2 && y >= 1 && y < 4 ? [255, 255, 255, 255] : [0, 0, 0, 255],
      );
      return { got, want };
    },
  },
  {
    name: 'the blend constant: a target blended as the constant alone',
    covers: ['setBlendConstant'],
    refusedOnCpu: 'blending',
    async run(device) {
      const t = target(device, 4, 4);
      const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
        blend: {
          color: { srcFactor: 'constant', dstFactor: 'zero', operation: 'add' },
          alpha: { srcFactor: 'constant', dstFactor: 'zero', operation: 'add' },
        },
      });
      const u = uniform(device, [1, 1, 1, 1]);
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
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: u } }]),
      );
      pass.setBlendConstant([0.2, 0.4, 0.6, 0.8]);
      pass.draw(3);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      return { got, want: image(4, 4, () => [51, 102, 153, 204]) };
    },
  },
  {
    name: 'culling: frontFace ccw in WebGPU clip space, the back face culled',
    covers: ['createRenderPipeline'],
    async run(device) {
      const t = target(device, 4, 4);
      const { pipeline, layout } = await pipelineOf(
        device,
        {
          wgsl: VERTEX_Q.wgsl,
          vertex: VERTEX_Q.vertex,
          fragment: UNIFORM_COLOUR.fragment,
          shade: VERTEX_Q.shade,
        },
        [UNIFORM_ENTRY],
        {
          buffers: [
            { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
          ],
          cullMode: 'back',
        },
      );
      const u = uniform(device, [1, 1, 1, 1]);
      const vertices = device.createBuffer({ size: 48, usage: ['vertex', 'copy-dst'] });
      device.writeBuffer(vertices, 0, new Float32Array([-1, -1, 0, -1, -1, 1, 0, -1, 0, 1, 1, -1]));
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
      pass.setVertexBuffer(0, vertices);
      pass.draw(6);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      const want = image(4, 4, (x, y) =>
        y + 0.5 > 2 * (x + 0.5) ? [255, 255, 255, 255] : [0, 0, 0, 255],
      );
      return { got, want };
    },
  },
  {
    name: 'a stencil reference: written where a draw passes, then tested equal',
    covers: ['setStencilReference'],
    refusedOnCpu: 'a depth or stencil test',
    async run(device) {
      const t = target(device, 4, 4);
      const ds = device.createTexture({
        size: [4, 4, 1],
        format: 'depth24plus-stencil8',
        usage: ['render'],
      });
      const write = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
        stencil: { compare: 'always', passOp: 'replace' },
      });
      const test = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
        stencil: { compare: 'equal', passOp: 'keep' },
      });
      const black = uniform(device, [0, 0, 0, 1]);
      const white = uniform(device, [1, 1, 1, 1]);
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
        depthStencilAttachment: {
          view: device.createView(ds),
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
          depthClearValue: 1,
          stencilLoadOp: 'clear',
          stencilStoreOp: 'store',
          stencilClearValue: 0,
        },
      });
      pass.setPipeline(write.pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(write.layout, [{ binding: 0, resource: { buffer: black } }]),
      );
      pass.setStencilReference(5);
      pass.setScissorRect(0, 0, 4, 1);
      pass.draw(3);
      pass.setScissorRect(0, 0, 4, 4);
      pass.setPipeline(test.pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup(test.layout, [{ binding: 0, resource: { buffer: white } }]),
      );
      pass.draw(3);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
      return {
        got,
        want: image(4, 4, (_x, y) => (y === 0 ? [255, 255, 255, 255] : [0, 0, 0, 255])),
      };
    },
  },
];
