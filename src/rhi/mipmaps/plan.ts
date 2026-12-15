import { mipNeedsText, mipPlanOf, type MipPlan } from '../../core/mip-format.js';
import type { RhiDevice } from '../rhi.js';

function lackOf(device: RhiDevice, plan: MipPlan): string | undefined {
  const has = (name: string): boolean => device.caps.hasFeature(name);
  const { needs } = plan;
  if (needs === undefined) return undefined;
  if (device.caps.shaderLanguage === 'glsl-es300') {
    if (has('EXT_color_buffer_float')) return undefined;
    if (needs === 'half-float' && has('EXT_color_buffer_half_float')) return undefined;
    return needs === 'half-float'
      ? 'this WebGL2 context has neither EXT_color_buffer_float nor EXT_color_buffer_half_float'
      : 'this WebGL2 context lacks EXT_color_buffer_float';
  }
  if (needs === 'rg11b10ufloat' && !has('rg11b10ufloat-renderable'))
    return 'this WebGPU device lacks the feature rg11b10ufloat-renderable';
  return undefined;
}

export function mipmapPlan(device: RhiDevice, format: string): MipPlan {
  const plan = mipPlanOf(format);
  if (typeof plan === 'string') throw new TypeError(plan);
  const lack = lackOf(device, plan);
  if (lack !== undefined) throw new TypeError(mipNeedsText(format, lack));
  return plan;
}
