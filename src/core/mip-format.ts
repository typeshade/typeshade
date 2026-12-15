import type { MipRule } from './mip-filter.js';

export type MipNeeds = 'half-float' | 'float' | 'rg11b10ufloat';

export interface MipPlan {
  readonly rule: MipRule;
  readonly max: readonly number[];
  readonly needs?: MipNeeds;
}

const UNORM8 = [255, 255, 255, 255];

const PLANS: Readonly<Record<string, MipPlan>> = {
  r8unorm: { rule: 'unorm', max: UNORM8 },
  rg8unorm: { rule: 'unorm', max: UNORM8 },
  rgba8unorm: { rule: 'unorm', max: UNORM8 },
  bgra8unorm: { rule: 'unorm', max: UNORM8 },
  rgb10a2unorm: { rule: 'unorm', max: [1023, 1023, 1023, 3] },
  'rgba8unorm-srgb': { rule: 'float', max: [] },
  'bgra8unorm-srgb': { rule: 'float', max: [] },
  r16float: { rule: 'float', max: [], needs: 'half-float' },
  rg16float: { rule: 'float', max: [], needs: 'half-float' },
  rgba16float: { rule: 'float', max: [], needs: 'half-float' },
  rg11b10ufloat: { rule: 'float', max: [], needs: 'rg11b10ufloat' },
  r32float: { rule: 'float', max: [], needs: 'float' },
  rg32float: { rule: 'float', max: [], needs: 'float' },
  rgba32float: { rule: 'float', max: [], needs: 'float' },
};

const refusal = (format: string, why: string): string =>
  `generateMipmaps(): a ${format} texture is not supported (Rule 11.11): ${why}`;

export function mipPlanOf(format: string): MipPlan | string {
  const plan = PLANS[format];
  if (plan !== undefined) return plan;
  if (/snorm/.test(format))
    return refusal(
      format,
      'an snorm format is not colour-renderable on every tier, and the blit that fills each level draws into it.',
    );
  if (/(uint|sint)/.test(format))
    return refusal(
      format,
      'an integer format has no filter, and the mean of integers has no single meaning on every tier.',
    );
  if (/^depth|stencil/.test(format))
    return refusal(
      format,
      'a depth or stencil format has no colour mean, and the blit draws colour.',
    );
  if (/^(bc\d|etc2|eac|astc)/.test(format))
    return refusal(format, 'a compressed format cannot be drawn into.');
  return refusal(format, `it takes ${Object.keys(PLANS).join(', ')}.`);
}

export const mipNeedsText = (format: string, lack: string): string =>
  refusal(format, `${lack}, so the blit that fills each level cannot draw into it.`);
