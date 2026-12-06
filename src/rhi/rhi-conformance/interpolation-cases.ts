import {
  pipelineOf,
  target,
  uniform,
  image,
  UNIFORM_ENTRY,
  VERTEX_Q,
  FLAT,
  interpolatedFrame,
  interpolatedTexel,
  QUAD_FLAT,
  flatQuadFrame,
  flatQuadImage,
} from './helpers.js';
import type { ConformanceCase } from './types.js';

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
      const t = target(device, 4, 4);
      const { pipeline, layout } = await pipelineOf(device, VERTEX_Q, [UNIFORM_ENTRY], {
        buffers: [
          { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
        ],
      });
      const fb = [0.5, 0.5, 2.5, 0.5, 0.5, 2.5, 2.5, 0.5, 2.5, 2.5, 0.5, 2.5];
      const ndc = fb.map((v, i) => (i % 2 === 0 ? v / 2 - 1 : 1 - v / 2));
      const vertices = device.createBuffer({ size: 48, usage: ['vertex', 'copy-dst'] });
      device.writeBuffer(vertices, 0, new Float32Array(ndc));
      const red = uniform(device, [1, 0, 0, 1]);
      const green = uniform(device, [0, 1, 0, 1]);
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
      pass.setVertexBuffer(0, vertices);
      pass.setBindGroup(
        0,
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: red } }]),
      );
      pass.draw(3);
      pass.end();
      const second = device.createBuffer({ size: 24, usage: ['vertex', 'copy-dst'] });
      device.writeBuffer(second, 0, new Float32Array(ndc.slice(6)));
      const pass2 = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: device.createView(t),
            loadOp: 'load',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass2.setPipeline(pipeline);
      pass2.setVertexBuffer(0, second);
      pass2.setBindGroup(
        0,
        device.createBindGroup(layout, [{ binding: 0, resource: { buffer: green } }]),
      );
      pass2.draw(3);
      pass2.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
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
      const t = target(device, 4, 4);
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
        {
          buffers: [
            { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
          ],
        },
      );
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
      pass.setBindGroup(0, device.createBindGroup(layout, []));
      pass.setVertexBuffer(0, vertices);
      pass.draw(6);
      pass.end();
      await device.submit([encoder]);
      const got = [...(await device.readTexture(t, 4))];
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
