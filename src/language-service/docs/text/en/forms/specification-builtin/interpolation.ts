import type { SpecificationBuiltinTexts } from '../../../form-types/specification-builtin.js';

export const INTERPOLATION_TEXTS: SpecificationBuiltinTexts['interpolation'] = {
  ends: [
    'The value that the result equals where `t` is 0.',
    'The value that the result equals where `t` is 1.',
  ],
  returns: '`a * (1 - t) + b * t`: the linear blend of `a` and `b`.',
  scalarFactor: 'The blend factor, a scalar. The one factor applies to every component.',
  vectorFactor: 'The blend factors, one for each component.',
  factor: 'The blend factor.',
  broadcast: (type) => ({
    params: [
      `The \`${type}\` that the result equals where \`t\` is 0.`,
      `The \`${type}\` that the result equals where \`t\` is 1.`,
      'The blend factor, an `f32`. The one factor applies to every component.',
    ],
    returns: `A \`${type}\`: the linear blend of \`a\` and \`b\`, \`a * (1 - t) + b * t\`.`,
  }),
};
