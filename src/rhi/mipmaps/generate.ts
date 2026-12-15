import { STAGE } from '../rhi.js';
import type {
  RhiBindGroupLayout,
  RhiCommandEncoder,
  RhiDevice,
  RhiRenderPipeline,
  RhiTexture,
} from '../rhi.js';
import type { CpuEncoder } from '../cpu/encoder.js';
import type { CpuTexture } from '../cpu/canvas.js';
import { cpuMipmapPlan, cpuMipmaps } from '../cpu/mipmaps.js';
import { mipmapPlan } from './plan.js';
import { BLIT_FRAGMENT_GLSL, BLIT_VERTEX_GLSL, BLIT_WGSL } from './shader.js';

interface Blit {
  readonly pipeline: RhiRenderPipeline;
  readonly layout: RhiBindGroupLayout;
}

const blits = new WeakMap<RhiDevice, Map<string, Blit>>();

function blitOf(device: RhiDevice, format: string): Blit {
  const plan = mipmapPlan(device, format);
  let cached = blits.get(device);
  if (cached === undefined) blits.set(device, (cached = new Map()));
  const known = cached.get(format);
  if (known !== undefined) return known;
  const glsl = device.caps.shaderLanguage === 'glsl-es300';
  const layout = device.createBindGroupLayout([
    {
      binding: 0,
      visibility: STAGE.fragment,
      name: 'src',
      label: 'src',
      texture: { sampleType: 'unfilterable-float', viewDimension: '2d', multisampled: false },
    },
  ]);
  const module = device.createShaderModule(glsl ? BLIT_VERTEX_GLSL : BLIT_WGSL(plan));
  const pipeline = device.createRenderPipelineSync({
    label: `the mip blit of ${format}`,
    layouts: [layout],
    module,
    vertex: { entryPoint: 'vs', buffers: [] },
    fragment: {
      entryPoint: 'fs',
      targets: [{ format }],
      ...(glsl ? { module: device.createShaderModule(BLIT_FRAGMENT_GLSL(plan)) } : {}),
    },
    primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
    multisample: { count: 1, mask: 0xffffffff },
  });
  const made = { pipeline, layout };
  cached.set(format, made);
  return made;
}

export function checkMipmaps(device: RhiDevice, texture: RhiTexture): void {
  if (device.caps.shaderLanguage === 'cpu') cpuMipmapPlan(texture as CpuTexture);
  else mipmapPlan(device, texture.format);
}

export function recordMipmaps(
  device: RhiDevice,
  encoder: RhiCommandEncoder,
  texture: RhiTexture,
): void {
  checkMipmaps(device, texture);
  if (texture.mipLevelCount < 2) return;
  if (device.caps.shaderLanguage === 'cpu') {
    const cpu = texture as CpuTexture;
    const plan = cpuMipmapPlan(cpu);
    (encoder as CpuEncoder).commands.push(() => cpuMipmaps(cpu, plan));
    return;
  }
  const blit = blitOf(device, texture.format);
  for (let level = 1; level < texture.mipLevelCount; level++) {
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: device.createView(texture, { baseMipLevel: level, mipLevelCount: 1 }),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        },
      ],
    });
    pass.setPipeline(blit.pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup(blit.layout, [
        {
          binding: 0,
          resource: {
            view: device.createView(texture, { baseMipLevel: level - 1, mipLevelCount: 1 }),
          },
        },
      ]),
    );
    pass.draw(3);
    pass.end();
  }
}
