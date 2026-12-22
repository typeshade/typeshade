import { SUPPORTED_TYPE_NAMES } from '../../compiler/ts/type-map.js';
import { scalarOfDeclaration } from '../builtin-signatures.js';

export type VecElem = 'f32' | 'i32' | 'u32' | 'f64' | 'bool';

export const VEC_TYPE_ELEM = new Map<string, VecElem>();
for (const name of SUPPORTED_TYPE_NAMES) {
  const m = /^vec([234])(f64|f|i|u|d|b)?$/.exec(name);
  if (!m) continue;
  const suffix = m[2];
  const elem: VecElem =
    suffix === undefined || suffix === 'f'
      ? 'f32'
      : suffix === 'i'
        ? 'i32'
        : suffix === 'u'
          ? 'u32'
          : suffix === 'b'
            ? 'bool'
            : 'f64';
  VEC_TYPE_ELEM.set(name, elem);
}

export const VEC_ARITIES: readonly (2 | 3 | 4)[] = [2, 3, 4];

export function vecTypeName(elem: VecElem, n: 2 | 3 | 4): string {
  if (elem === 'f32') return `vec${n}`;
  if (elem === 'f64') return `vec${n}f64`;
  if (elem === 'bool') return `vec${n}b`;
  return `vec${n}${elem === 'i32' ? 'i' : 'u'}`;
}

const SWIZZLE_FAMILIES = ['xyzw', 'rgba'] as const;

function swizzleBases(n: 2 | 3 | 4, elem: VecElem): string {
  const vectors = VEC_ARITIES.map((k) => vecTypeName(elem, k)).join(', ');
  return SWIZZLE_FAMILIES.map((family) => {
    const letters = [...family.slice(0, n)].map((c) => `'${c}'`).join(' | ');
    return `VecSwizzles<${letters}, ${vectors}>`;
  }).join(',\n    ');
}

const singleLetters = (n: 2 | 3 | 4, elem: VecElem): string[] =>
  SWIZZLE_FAMILIES.flatMap((family) => [...family.slice(0, n)].map((c) => `  ${c}: ${elem}`));

const vecInterfaces = (elem: VecElem): string =>
  VEC_ARITIES.map((n) => {
    const head =
      elem === 'f64'
        ? [`  readonly [vec64Tag]: ${n}`, ...Array.from({ length: n }, (_, i) => `  ${i}: f64`)]
        : [`  readonly [vecTag]: readonly ['${elem}', ${n}]`, `  [index: number]: ${elem}`];
    return [
      `interface ${vecTypeName(elem, n)}`,
      `  extends ${swizzleBases(n, elem)} {`,
      ...head,
      ...singleLetters(n, elem),
      '}',
    ].join('\n');
  }).join('\n');

export const F32_VEC_TYPE_NAMES: readonly string[] = VEC_ARITIES.map((n) => vecTypeName('f32', n));

export const VEC64_TYPE_NAMES: readonly string[] = VEC_ARITIES.map((n) => vecTypeName('f64', n));

const scalarBrands = ['f32', 'i32', 'u32', 'f64']
  .map(
    (name) =>
      `declare const ${name}Tag: unique symbol\ntype ${name} = number & { readonly [${name}Tag]?: true }`,
  )
  .join('\n');

const vecTypeAliases = [...VEC_TYPE_ELEM.entries()]
  .map(([name, elem]) => {
    const n = Number(name.match(/\d/)![0]) as 2 | 3 | 4;
    const canonical = vecTypeName(elem, n);
    return name === canonical ? '' : `type ${name} = ${canonical}`;
  })
  .filter(Boolean)
  .join('\n');

export const VECTOR_TYPES_DTS = `// Generated ambient declarations for TypeShade authoring — see ambient.ts.

${scalarBrands}
type bool = boolean

// A local stand-in for the standard-lib \`Pick\` helper: this program is compiled with \`lib: []\`
// (design doc §6), so \`lib.es5.d.ts\` — and every helper it declares, \`Pick\` included — is never
// part of the program. Without this, the vector shape that once used it silently resolved to an
// error type and every vector type collapsed to \`any\` (no false positives, but no real
// checking either); a matrix's lanes use it now.
type Pick<T, K extends keyof T> = { [P in K]: T[P] }
// A table over a closed set of keys (change 0081): the compiler takes a union of string
// literals, dense enums and integer literal domains as K, and holds the table as array<T, N>.
type Record<K extends keyof any, T> = { [P in K]: T }

// The constructor type a mixin takes (surface document §29): any class, whatever its fields.
// TypeScript needs a base of this shape to accept \`class extends Base\`, and the compiler
// never reads it — the mixin runs when the file is compiled. Declaring your own, as the
// TypeScript handbook does, works just as well; this is here so a shader author does not have
// to know the incantation.
type AnyClass = new (...args: any[]) => object

type VecSwizzles<L extends string, V2, V3, V4> = { [K in \`\${L}\${L}\`]: V2 } & {
  [K in \`\${L}\${L}\${L}\`]: V3
} & { [K in \`\${L}\${L}\${L}\${L}\`]: V4 }

declare const vecTag: unique symbol
// The lanes an emulated-double vector may be indexed by, as NUMERIC LITERAL keys rather than
// an index signature. That is the compiler's rule exactly (§39): \`v[1]\` is a swizzle of the
// hi and lo planes and lowers, \`v[i]\` with a variable \`i\` would have to swizzle by a value
// and is refused, and \`v[2]\` on a \`vec2f64\` is out of range. An index signature would admit
// all three; leaving them out would admit none.
type LaneKeys<N extends 2 | 3 | 4> = N extends 2 ? 0 | 1 : N extends 3 ? 0 | 1 | 2 : 0 | 1 | 2 | 3
${vecInterfaces('f32')}
${vecInterfaces('i32')}
${vecInterfaces('u32')}
/** Vectors of bools (§27): what a comparison of two vectors yields, componentwise. Not
 * \`Numeric\`: no arithmetic, only \`any\`, \`all\`, \`select\` and \`!\`. */
${vecInterfaces('bool')}
type BoolVec = vec2b | vec3b | vec4b

declare const vec64Tag: unique symbol
/** An \`f64\` vector swizzles like any other (§39): the fp64 pass rebuilds the picked lanes
 * out of the hi and lo planes it lowers the vector into, so \`v.x\` is an \`f64\` and \`v.xy\` a
 * \`vec2f64\`. A one-component pick and a multi-component one are the two shapes WGSL gives,
 * and the colour aliases name the same lanes. \`v[i]\` is the same pick by a CONSTANT index;
 * the index signature is not declared, because a dynamic one has no lowering. */
${vecInterfaces('f64')}
/** The emulated-double vectors as one union — what the cross-lane reductions widen to (§39).
 * Kept apart from \`Numeric\`, which is the set every componentwise builtin takes. */
type Vec64Any = vec2f64 | vec3f64 | vec4f64

${vecTypeAliases}

/** The vector a \`vecN<T>(...)\` call builds, from the type argument the author wrote (#150).
 *
 * Keyed on \`keyof\`, not on assignability. The scalar brands are OPTIONAL properties (see the
 * note above \`scalarBrands\`), which keeps a plain \`number\` flowing into any of them but also
 * makes \`f32\` and \`u32\` mutually ASSIGNABLE — so \`T extends u32\` matches every scalar and
 * cannot tell them apart. \`keyof\` sees a declared key whether or not it is optional, so
 * \`typeof u32Tag extends keyof T\` is exactly "T is the u32 brand". \`bool\` is \`boolean\` and
 * carries no tag, so it is discriminated by assignability, where it is genuinely disjoint. */
type VecElemOf<T, U, I, D, B, F> = T extends boolean
  ? B
  : typeof u32Tag extends keyof T
    ? U
    : typeof i32Tag extends keyof T
      ? I
      : typeof f64Tag extends keyof T
        ? D
        : F
/** What \`bitcast<T>\` reads: the OTHER 32-bit type, or a vector of it of the same width
 * (change 0044). The scalar arm is keyed on \`keyof\` for the same reason \`VecElemOf\` is — the
 * scalar brands are optional properties, so \`f32 extends u32\` is true and a conditional written
 * on assignability collapses to one arm for both instantiations. The vector arms can use
 * assignability: each vector's \`vecTag\` names its element and width, so no two are assignable. */
type BitcastArg<T> = T extends vec2u
  ? vec2
  : T extends vec3u
    ? vec3
    : T extends vec4u
      ? vec4
      : T extends vec2
        ? vec2u
        : T extends vec3
          ? vec3u
          : T extends vec4
            ? vec4u
            : typeof u32Tag extends keyof T
              ? f32
              : u32
type VecFor2<T> = VecElemOf<T, vec2u, vec2i, vec2f64, vec2b, vec2>
type VecFor3<T> = VecElemOf<T, vec3u, vec3i, vec3f64, vec3b, vec3>
type VecFor4<T> = VecElemOf<T, vec4u, vec4i, vec4f64, vec4b, vec4>

/** The scalar a builtin's scalar overload returns (change 0063): that of the first argument
 * that carries a brand, \`bool\` for a boolean, \`number\` when none does, which is WGSL's
 * abstract numeric (Rule 12.7). \`builtin-signatures.ts\` generates it from the brand table
 * its overloads are read by. */
${scalarOfDeclaration()}

type Numeric = number | vec2 | vec3 | vec4 | vec2i | vec3i | vec4i | vec2u | vec3u | vec4u

`;
