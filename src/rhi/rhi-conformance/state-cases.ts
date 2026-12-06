import { STAGE, type RhiDevice } from '../rhi.js';
import {
  FULL_SCREEN_GLSL,
  FULL_SCREEN_SHADE,
  FULL_SCREEN_WGSL,
  UNIFORM_COLOUR,
  UNIFORM_ENTRY,
  image,
  pipelineOf,
  target,
  uniform,
} from './helpers.js';
import type { ConformanceCase } from './types.js';

const MASKS = [1, 2, 4, 8, 15] as const;
const CLEARED = [51, 102, 153, 204] as const;

async function maskedFrame(device: RhiDevice, writeMask: number): Promise<number[]> {
  const t = target(device, 2, 2);
  const { pipeline, layout } = await pipelineOf(device, UNIFORM_COLOUR, [UNIFORM_ENTRY], {
    writeMask,
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({
    colorAttachments: [
      {
        view: device.createView(t),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0.2, 0.4, 0.6, 0.8],
      },
    ],
  });
  pass.setPipeline(pipeline);
  pass.setBindGroup(
    0,
    device.createBindGroup(layout, [
      { binding: 0, resource: { buffer: uniform(device, [1, 1, 1, 1]) } },
    ]),
  );
  pass.draw(3);
  pass.end();
  await device.submit([encoder]);
  return [...(await device.readTexture(t, 4))];
}

const FILTERED = [0, 252] as const;

async function filteredFrame(device: RhiDevice, w: number): Promise<number[]> {
  const texels = FILTERED.flatMap((v) => [v, v, v, 255]);
  const tex = device.createTexture({
    size: [2, 1, 1],
    format: 'rgba8unorm',
    usage: ['sampled', 'copy-dst'],
  });
  device.writeTexture(tex, new Uint8Array(texels), 8, 2, 1);
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'nearest',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
  });
  const t = target(device, w, 1);
  const size = `${String(w)}.0, 1.0`;
  const { pipeline, layout } = await pipelineOf(
    device,
    {
      wgsl: `@group(0) @binding(0) var tex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
${FULL_SCREEN_WGSL}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return textureSample(tex, smp, p.xy / vec2f(${size}));
}`,
      vertex: FULL_SCREEN_GLSL,
      fragment: `#version 300 es
precision highp float;
uniform highp sampler2D tex;
layout(location = 0) out vec4 o;
void main() { o = texture(tex, gl_FragCoord.xy / vec2(${size})); }
`,
      shade: `"use typeshade";
declare const tex: texture_2d<f32>;
declare const smp: sampler;
${FULL_SCREEN_SHADE}
@fragment export function fs(p: builtin<"position">): vec4 {
  return textureSample(tex, smp, p.xy / vec2(${size}));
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
      { view: device.createView(t), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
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
  return [...(await device.readTexture(t, 4))];
}

const grey = (v: number): number[] => [v, v, v, 255];

export const STATE_CASES: readonly ConformanceCase[] = [
  {
    name: 'the write mask: red, green, blue, alpha and all, each over a cleared target',
    covers: ['createRenderPipeline'],
    async run(device) {
      const got: number[] = [];
      for (const m of MASKS) got.push(...(await maskedFrame(device, m)));
      const want = MASKS.flatMap((m) =>
        image(2, 2, () => CLEARED.map((c, k) => (((m >> k) & 1) === 1 ? 255 : c))),
      );
      return { got, want };
    },
  },
  {
    name: 'linear magnification between texel centres, clamped at the edges',
    covers: ['createSampler'],
    refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
    async run(device) {
      return {
        got: await filteredFrame(device, 4),
        want: [0, 63, 189, 252].flatMap(grey),
      };
    },
  },
  {
    name: 'linear minification: one pixel over two texels',
    covers: ['createSampler'],
    refusedOnCpu: 'which the CPU tier does not support yet (Rule 8.24, Rule 11.7)',
    async run(device) {
      return { got: await filteredFrame(device, 1), want: grey(126) };
    },
  },
];
