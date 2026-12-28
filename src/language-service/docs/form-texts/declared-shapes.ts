import { splitTopLevel } from '../../ambient/declared-function.js';
import type { DeclaredTypeParameter } from '../../ambient/declared-function.js';
import {
  ANY_EXTENT,
  ANY_KINDS,
  scalarShape,
  vecShape,
  type Kinds,
  type Shape,
} from '../spec-remarks/shape.js';

const NUMERIC_KINDS: Kinds = new Set(['f', 'i', 'u']);
const KIND_OF_SUFFIX: Readonly<Record<string, Kinds>> = {
  '': new Set(['f']),
  i: new Set(['i']),
  u: new Set(['u']),
  b: new Set(['b']),
};
const KIND_OF_SCALAR: Readonly<Record<string, Kinds>> = {
  f32: new Set(['f']),
  i32: new Set(['i']),
  u32: new Set(['u']),
  bool: new Set(['b']),
};
const ALIASES: Readonly<Record<string, string>> = {
  Numeric: 'number | vec2 | vec3 | vec4 | vec2i | vec3i | vec4i | vec2u | vec3u | vec4u',
  BoolVec: 'vec2b | vec3b | vec4b',
  Vec64Any: 'vec2f64 | vec3f64 | vec4f64',
  TextureElem: 'f32 | i32 | u32',
  TexelCoord2: 'vec2i | vec2u',
  TexelCoord3: 'vec3i | vec3u',
};
const NEVER_AGREES: Shape = { cls: 'opaque:no spec type', extent: '', kinds: new Set() };

function shapesOfName(name: string): readonly Shape[] | undefined {
  if (name === 'number') return [scalarShape(NUMERIC_KINDS)];
  if (name in KIND_OF_SCALAR) return [scalarShape(KIND_OF_SCALAR[name]!)];
  if (name === 'f64') return [NEVER_AGREES];
  const vec = /^(?:vec|VecFor)([234])(f64|[iub]?)(?:<T>)?$/.exec(name);
  if (vec !== null)
    return vec[2] === 'f64' ? [NEVER_AGREES] : [vecShape(vec[1]!, KIND_OF_SUFFIX[vec[2]!]!)];
  const mat = /^mat([234])x([234])(<f64>)?$/.exec(name);
  if (mat !== null)
    return mat[3] !== undefined
      ? [NEVER_AGREES]
      : [{ cls: 'mat', extent: `${mat[1]!}x${mat[2]!}`, kinds: KIND_OF_SUFFIX['']! }];
  if (/^sampler(_comparison)?$/.test(name)) return [{ cls: name, extent: '', kinds: ANY_KINDS }];
  const texture = /^(texture_\w+?)(?:<(\w+)>)?$/.exec(name);
  if (texture !== null) {
    const elements = texture[2];
    const kinds =
      elements === undefined
        ? undefined
        : elements in KIND_OF_SCALAR
          ? KIND_OF_SCALAR[elements]
          : NUMERIC_KINDS;
    return [
      {
        cls: `texture:${texture[1]!}`,
        extent: '',
        kinds: kinds ?? ANY_KINDS,
      },
    ];
  }
  const storageTexture = /^(texture_storage_\w+)<\w+,\s*\w+>$/.exec(name);
  if (storageTexture !== null)
    return [{ cls: `texture:${storageTexture[1]!}`, extent: '', kinds: NUMERIC_KINDS }];
  const storageTexel = /^StorageTexel<\w+>$/.exec(name);
  if (storageTexel !== null) return [vecShape('4', new Set(['f', 'i', 'u']))];
  return undefined;
}

const BITCAST_ARGUMENT = /^BitcastArg<\w+>$/;
const TYPE_OR_NEVER = /^(\w+) extends .* \? never : \1 : never$/;

export const filteredParameterOf = (type: string): string =>
  TYPE_OR_NEVER.exec(type.replace(/\s+/g, ' ').trim())?.[1] ?? type;

function shapesOfPart(part: string): readonly Shape[] | undefined {
  const text = part.replace(/\s+/g, ' ').trim();
  const alias = ALIASES[BITCAST_ARGUMENT.test(text) ? 'Numeric' : text];
  return alias === undefined ? shapesOfName(text) : declaredAlternatives(alias, []);
}

export function declaredAlternatives(
  type: string,
  typeParameters: readonly DeclaredTypeParameter[],
): readonly Shape[] | undefined {
  const parameter = typeParameters.find((p) => p.name === type);
  if (parameter !== undefined)
    return parameter.constraint === undefined
      ? [scalarShape(NUMERIC_KINDS), vecShape(ANY_EXTENT, NUMERIC_KINDS)]
      : declaredAlternatives(parameter.constraint, []);
  const parts = splitTopLevel(type, '|')
    .filter((part) => part !== '')
    .map(shapesOfPart);
  return parts.some((shapes) => shapes === undefined) ? undefined : parts.flatMap((s) => s!);
}
