import type { Domain } from '../../../form-types/facts.js';
import type { ShapingTexts } from '../../../form-types/specification-shapes.js';
import { allOf } from '../lists.js';

const VECTORS: Readonly<Record<Domain, string>> = {
  f32_f16: '`vec2`, `vec3` or `vec4`',
  fiu32_f16: '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`',
  fi32_f16: '`vec2`, `vec3`, `vec4`, `vec2i`, `vec3i` or `vec4i`',
  iu32: '`vec2i`, `vec3i`, `vec4i`, `vec2u`, `vec3u` or `vec4u`',
};

const SCALARS: Readonly<Record<Domain, string>> = {
  f32_f16: '`f32`',
  fiu32_f16: '`f32`, `i32` or `u32`',
  fi32_f16: '`f32` or `i32`',
  iu32: '`i32` or `u32`',
};

const f64VectorNote = (f64: boolean): string => (f64 ? ' It may be an `f64` vector.' : '');

export const SHAPING_TEXTS: ShapingTexts = {
  argument(text, { kind, domain, sameTypeAs, f64, vectorOnly }) {
    if (kind === 'plain') return `${text} Its type is \`f32\`.`;
    if (kind === 'scalar') return `${text} Its type is ${SCALARS[domain]}.`;
    if (sameTypeAs !== undefined) return `${text} Its type is that of \`${sameTypeAs}\`.`;
    if (kind === 'vec') return `${text} Its type is ${VECTORS[domain]}.`;
    const extra = f64 ? ', an `f64` vector included' : '';
    if (vectorOnly) return `${text} Its type is ${VECTORS[domain]}${extra}.`;
    return `${text} Its type is ${SCALARS[domain]} or ${VECTORS[domain]}${extra}.`;
  },
  result(text, { kind, domain, first }) {
    if (kind === 'plain') return `${text} It is an \`f32\`.`;
    if (kind === 'scalar')
      return domain === 'f32_f16'
        ? `${text} It is an \`f32\`.`
        : `${text} Its type is the scalar type of \`${first}\`.`;
    if (kind === 'vec')
      return `${text} Its type is that of \`${first}\`. The call works on each component.`;
    return `${text} Its type is that of \`${first}\`. A vector gives one result for each component.`;
  },
  sameTypeResult: (text, first) => `${text} Its type is that of \`${first}\`.`,
  vectorTypeParameter: (names, domain) =>
    `The vector type of ${allOf(names)}: ${VECTORS[domain]}. ${names.length > 1 ? 'They have one type.' : ''}`.trim(),
  genericVectorTypeParameter: (names, domain, f64) =>
    `The vector type of ${allOf(names)}: ${VECTORS[domain]}.${f64VectorNote(f64)}`,
  genericTypeParameter: (names, domain, f64) =>
    `The scalar or vector type of ${allOf(names)}: ${SCALARS[domain]} or ${VECTORS[domain]}.${f64VectorNote(f64)}`,
  scalarTypeParameter: (name, domain) => `The scalar type of \`${name}\`: ${SCALARS[domain]}.`,
};
