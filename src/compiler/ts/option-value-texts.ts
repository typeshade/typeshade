export const interpolateUnsupportedText = (written: string): string =>
  `interpolate is written "${written}", which is not supported yet. Write the type as a ` +
  'string, "flat", "linear" or "perspective", or an alias of one: { interpolate: "flat" }.';

export const blendUnionText = (written: string): string =>
  `blend_src is written "${written}", which is more than one value: it takes the literal 0 ` +
  'or 1. A type that allows either does not say which one the program means. Write ' +
  '{ blend_src: 0 } or { blend_src: 1 }.';

export const blendOtherText = (written: string): string =>
  `blend_src is written "${written}", which the compiler does not read as 0 or 1. It reads ` +
  'the literal 0 or 1, or an alias of one: write { blend_src: 0 } or { blend_src: 1 }.';

export const blendUnsupportedText = (written: string): string =>
  `blend_src is written "${written}", which is not supported yet. Write the literal 0 or 1, ` +
  'or an alias of one: { blend_src: 0 } or { blend_src: 1 }.';
