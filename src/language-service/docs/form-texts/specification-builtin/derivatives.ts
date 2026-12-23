import { ENGLISH } from '../../text/en/index.js';
import type { Kind } from '../../text/form-types/facts.js';
import type { DerivativeName } from '../../text/form-types/specification-builtin.js';
import type { FormTexts } from '../types.js';
import { merged, shaped } from './shapes.js';

const t = ENGLISH.forms.specificationBuiltin.derivatives;

const derivative = (name: DerivativeName): FormTexts => {
  const entry = (kind: Kind) =>
    shaped(
      { kind, domain: 'f32_f16', names: ['x'], f64: true },
      { params: [t.param], returns: t.returns[name] },
    );
  return {
    [`fn ${name}(f32) -> f32`]: entry('plain'),
    [`fn ${name}<N: num>(vec<N, f32>) -> vec<N, f32>`]: entry('vec'),
    [`${name}(T)`]: entry('generic'),
  };
};

export const DERIVATIVE_FORM_TEXTS: FormTexts = merged(
  derivative('dpdx'),
  derivative('dpdy'),
  derivative('fwidth'),
  derivative('dpdxCoarse'),
  derivative('dpdxFine'),
  derivative('dpdyCoarse'),
  derivative('dpdyFine'),
  derivative('fwidthCoarse'),
  derivative('fwidthFine'),
);
