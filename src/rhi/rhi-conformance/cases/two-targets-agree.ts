import { target, FULL_SCREEN_GLSL, FULL_SCREEN_SHADE, FULL_SCREEN_WGSL } from '../helpers.js';
import type { Programs } from '../helpers.js';
import type { ConformanceCase } from '../types.js';

const PROGRAMS: Programs = {
  wgsl: `struct O { @location(0) a: vec4f, @location(1) b: vec4f }
${FULL_SCREEN_WGSL}
@fragment fn fs() -> O { return O(vec4f(0.2, 0.9, 0.4, 0.9), vec4f(0.6, 0.9, 0.2, 0.9)); }`,
  vertex: FULL_SCREEN_GLSL,
  fragment: `#version 300 es
precision highp float;
layout(location = 0) out vec4 a;
layout(location = 1) out vec4 b;
void main() { a = vec4(0.2, 0.9, 0.4, 0.9); b = vec4(0.6, 0.9, 0.2, 0.9); }
`,
  shade: `"use typeshade";
interface Colors { a: location<0, vec4>; b: location<1, vec4>; }
${FULL_SCREEN_SHADE}
@fragment export function fs(): Colors {
  return { a: vec4(0.2, 0.9, 0.4, 0.9), b: vec4(0.6, 0.9, 0.2, 0.9) };
}
`,
};

const ADD = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };

export const twoTargetsAgree: ConformanceCase = {
  name: 'two colour targets with one blend and one write mask, drawn in one pass',
  covers: ['createRenderPipeline', 'beginRenderPass'],
  refusedOnCpu: 'blending',
  async run(device) {
    const language = device.caps.shaderLanguage;
    const glsl = language === 'glsl-es300';
    const targetState = { format: 'rgba8unorm', blend: { color: ADD, alpha: ADD }, writeMask: 5 };
    const pipeline = await device.createRenderPipeline({
      label: 'a conformance pipeline',
      layouts: [],
      module: device.createShaderModule(
        glsl ? PROGRAMS.vertex : language === 'cpu' ? PROGRAMS.shade : PROGRAMS.wgsl,
      ),
      vertex: { entryPoint: 'vs', buffers: [] },
      fragment: {
        entryPoint: 'fs',
        targets: [targetState, targetState],
        ...(glsl ? { module: device.createShaderModule(PROGRAMS.fragment) } : {}),
      },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      multisample: { count: 1, mask: 0xffffffff },
    });
    const first = target(device, 2, 2);
    const second = target(device, 2, 2);
    const attachment = (t: typeof first) => ({
      view: device.createView(t),
      loadOp: 'clear' as const,
      storeOp: 'store' as const,
      clearValue: [0.2, 0.4, 0.6, 0.8] as [number, number, number, number],
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [attachment(first), attachment(second)],
    });
    pass.setPipeline(pipeline);
    pass.draw(3);
    pass.end();
    await device.submit([encoder]);
    const got = [...(await device.readTexture(first, 4)), ...(await device.readTexture(second, 4))];
    const texel = (...t: number[]) => [t, t, t, t].flat();
    return { got, want: [...texel(102, 102, 255, 204), ...texel(204, 102, 204, 204)] };
  },
};
