import type { Domain } from '../../../form-types/facts.js';
import type { ShapingTexts } from '../../../form-types/specification-shapes.js';
import { allOf, oneOf } from '../lists.js';

const VECTORS: Readonly<Record<Domain, string>> = {
  f32_f16: '`vec2`, `vec3` or `vec4`',
  fiu32_f16: '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`',
  fi32_f16: '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i` or `vec4i`',
  iu32: '`vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`',
};

const SCALARS: Readonly<Record<Domain, readonly string[]>> = {
  f32_f16: ['f32'],
  fiu32_f16: ['f32', 'i32', 'u32'],
  fi32_f16: ['f32', 'i32'],
  iu32: ['i32', 'u32'],
};

const scalarsOf = (domain: Domain, f64: boolean): string =>
  oneOf(f64 ? [...SCALARS[domain], 'f64'] : SCALARS[domain]);

const vectorsOf = (domain: Domain, f64: boolean): string =>
  f64 ? `${VECTORS[domain]}, or a vector of \`f64\`` : VECTORS[domain];

export const SHAPING_TEXTS: ShapingTexts = {
  argument(text, { kind, domain, sameTypeAs, f64, vectorOnly }) {
    if (kind === 'plain' || kind === 'scalar')
      return `${text} Its type is ${scalarsOf(domain, f64)}.`;
    if (sameTypeAs !== undefined) return `${text} Its type is that of \`${sameTypeAs}\`.`;
    if (kind === 'vec' || vectorOnly) return `${text} Its type is ${vectorsOf(domain, f64)}.`;
    return `${text} Its type is ${scalarsOf(domain, f64)}, or ${vectorsOf(domain, f64)}.`;
  },
  result(text, { kind, domain, first, f64 }) {
    if (kind === 'plain' || (kind === 'scalar' && domain === 'f32_f16'))
      return f64 ? `${text} It has the type of \`${first}\`.` : `${text} It is an \`f32\`.`;
    if (kind === 'scalar') return `${text} Its type is the scalar type of \`${first}\`.`;
    if (kind === 'vec')
      return `${text} Its type is that of \`${first}\`. The call works on each component.`;
    return `${text} Its type is that of \`${first}\`. A vector gives one result for each component.`;
  },
  sameTypeResult: (text, first) => `${text} Its type is that of \`${first}\`.`,
  vectorTypeParameter: (names, domain, f64) =>
    `The vector type of ${allOf(names)}: ${vectorsOf(domain, f64)}. ${names.length > 1 ? 'They have one type.' : ''}`.trim(),
  genericVectorTypeParameter: (names, domain, f64) =>
    `The vector type of ${allOf(names)}: ${vectorsOf(domain, f64)}.`,
  genericTypeParameter: (names, domain, f64) =>
    `The scalar or vector type of ${allOf(names)}: ${scalarsOf(domain, f64)}, or ${vectorsOf(domain, f64)}.`,
  scalarTypeParameter: (name, domain, f64) =>
    `The scalar type of \`${name}\`: ${scalarsOf(domain, f64)}.`,
};
