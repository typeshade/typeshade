import type { BindingDecl } from '../../../core/ir/index.js';
import type { ResourceDeclaration } from '../../../core/sampler-declaration.js';
import {
  SAMPLER_DEFAULTS,
  SAMPLER_MEMBERS,
  samplerStateOf,
} from '../../../core/reflect/sampler-state.js';
import { TS_CODES, type TsCode } from '../codes.js';

export const SAMPLER_KEYS = SAMPLER_MEMBERS;

const FILTERS = ['nearest', 'linear'];
const ADDRESS_MODES = ['clamp-to-edge', 'repeat', 'mirror-repeat'];
const COMPARES = [
  'never',
  'less',
  'equal',
  'less-equal',
  'greater',
  'not-equal',
  'greater-equal',
  'always',
];

const OPTIONS: Readonly<Record<string, readonly string[]>> = {
  magFilter: FILTERS,
  minFilter: FILTERS,
  mipmapFilter: FILTERS,
  addressModeU: ADDRESS_MODES,
  addressModeV: ADDRESS_MODES,
  addressModeW: ADDRESS_MODES,
  compare: COMPARES,
};

const show = (v: unknown): string =>
  typeof v === 'number' ? String(v) : (JSON.stringify(v) ?? String(v));

const list = (xs: readonly string[]): string => xs.map((x) => `'${x}'`).join(', ');

export function checkSamplerState(
  b: BindingDecl,
  d: ResourceDeclaration,
  at: (code: TsCode, message: string) => void,
): void {
  const bad = (message: string): void => at(TS_CODES.TYPE_MISMATCH, message);
  const value = (k: string): unknown => (d as Record<string, unknown>)[k];
  for (const [k, options] of Object.entries(OPTIONS)) {
    const v = value(k);
    if (v !== undefined && !options.includes(v as string))
      return bad(
        `The member '${k}' of the sampler '${b.name}' is ${show(v)}. WebGPU takes ${list(options)}.`,
      );
  }
  for (const k of ['lodMinClamp', 'lodMaxClamp', 'maxAnisotropy'] as const) {
    const v = value(k);
    if (v !== undefined && (typeof v !== 'number' || !Number.isFinite(v)))
      return bad(
        `The member '${k}' of the sampler '${b.name}' is ${show(v)}. It takes a finite number.`,
      );
  }
  const comparison = b.type.kind === 'sampler-comparison';
  if (comparison && d.compare === undefined)
    return bad(
      `The sampler '${b.name}' is a sampler_comparison, so its declaration needs 'compare', for example 'less'.`,
    );
  if (!comparison && d.compare !== undefined)
    return bad(
      `The sampler '${b.name}' is a plain sampler, and 'compare' makes a comparison sampler. Declare the binding as sampler_comparison, or remove 'compare'.`,
    );
  const lodMin = d.lodMinClamp ?? SAMPLER_DEFAULTS.lodMinClamp;
  const lodMax = d.lodMaxClamp ?? SAMPLER_DEFAULTS.lodMaxClamp;
  const aniso = d.maxAnisotropy ?? SAMPLER_DEFAULTS.maxAnisotropy;
  if (lodMin < 0)
    return bad(`The 'lodMinClamp' of the sampler '${b.name}' is ${lodMin}. It must be 0 or more.`);
  if (lodMax < lodMin)
    return bad(
      `The 'lodMaxClamp' of the sampler '${b.name}' is ${lodMax}, below its 'lodMinClamp' ${lodMin}.`,
    );
  if (!Number.isInteger(aniso) || aniso < 1)
    return bad(
      `The 'maxAnisotropy' of the sampler '${b.name}' is ${aniso}. It must be a whole number, 1 or more.`,
    );
  if (aniso > 1) {
    const state = samplerStateOf(d);
    const notLinear = (['magFilter', 'minFilter', 'mipmapFilter'] as const).filter(
      (k) => state[k] !== 'linear',
    );
    if (notLinear.length > 0)
      bad(
        `The 'maxAnisotropy' of the sampler '${b.name}' is ${aniso}, and WebGPU needs 'magFilter', 'minFilter' and 'mipmapFilter' all 'linear' for a value above 1. ${notLinear.map((k) => `'${k}'`).join(', ')} ${notLinear.length === 1 ? 'is' : 'are'} not.`,
      );
  }
}
