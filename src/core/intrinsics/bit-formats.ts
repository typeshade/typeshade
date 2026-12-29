import { LANE_LETTERS } from '../ir/lanes.js';
import { GLSL_BIT_FORMAT_PARAMETERS } from '../glsl-writer-names.js';
import type { ShaderType } from '../ir/types.js';

const join = (args: readonly string[]): string => args.join(', ');

type Text = (args: readonly string[]) => string;

const AXES = [...LANE_LETTERS];

// Why: GLSL ES 3.00 leaves the direction of `round` at one half to the driver, and WGSL defines the pack as floor(0.5 + x).
const packUnorm = (v: string): string =>
  `(${AXES.map((c, i) => {
    const byte = `uint(floor(0.5 + clamp(${v}.${c}, 0.0, 1.0) * 255.0))`;
    return i === 0 ? byte : `(${byte} << ${String(i * 8)})`;
  }).join(' | ')})`;

const packSnorm = (v: string): string =>
  `(${AXES.map((c, i) => {
    const byte = `uint(int(floor(0.5 + clamp(${v}.${c}, -1.0, 1.0) * 127.0)) & 0xFF)`;
    return i === 0 ? byte : `(${byte} << ${String(i * 8)})`;
  }).join(' | ')})`;

const unpackUnorm = (v: string): string =>
  `(vec4(uvec4(${v}, ${v} >> 8, ${v} >> 16, ${v} >> 24) & 0xFFu) / 255.0)`;

const unpackSnorm = (v: string): string =>
  `max(vec4(ivec4(uvec4(${v}, ${v} >> 8, ${v} >> 16, ${v} >> 24) << 24) >> 24) / 127.0, vec4(-1.0))`;

// Why: one biased exponent cannot hold 2^-149 to 2^128, so the scale is the product of two halves.
const ldexpText = (x: string, e: string): string =>
  `(${x} * intBitsToFloat(((${e} >> 1) + 127) << 23) * intBitsToFloat(((${e} - (${e} >> 1)) + 127) << 23))`;

// Why: in one paired packHalf2x16, a component that overflows binary16 carries into its neighbour.
const quantized =
  (n: 2 | 3 | 4) =>
  (v: string): string =>
    `vec${String(n)}(${AXES.slice(0, n)
      .map((c) => `unpackHalf2x16(packHalf2x16(vec2(${v}.${c}, 0.0))).x`)
      .join(', ')})`;

const [VALUE, EXPONENT] = GLSL_BIT_FORMAT_PARAMETERS;

const helper = (
  fn: string,
  ret: string,
  params: string,
  body: string,
): { readonly fn: string; readonly def: string } => ({
  fn,
  def: `${ret} ${fn}(${params}) {\n  return ${body};\n}`,
});

const LDEXP_TYPES = [
  ['float', 'int'],
  ['vec2', 'ivec2'],
  ['vec3', 'ivec3'],
  ['vec4', 'ivec4'],
] as const;

const ldexpDef = ([x, e]: (typeof LDEXP_TYPES)[number]): string =>
  helper(
    '_ldexp',
    `highp ${x}`,
    `highp ${x} ${VALUE}, highp ${e} ${EXPONENT}`,
    ldexpText(VALUE, EXPONENT),
  ).def;

const quantizeHelper = (n: 2 | 3 | 4): { readonly fn: string; readonly def: string } =>
  helper(
    '_quantizeF16',
    `highp vec${String(n)}`,
    `highp vec${String(n)} ${VALUE}`,
    quantized(n)(VALUE),
  );

export const BIT_FORMAT_HELPERS = {
  pack4x8unorm: helper('_pack4x8unorm', 'highp uint', `highp vec4 ${VALUE}`, packUnorm(VALUE)),
  pack4x8snorm: helper('_pack4x8snorm', 'highp uint', `highp vec4 ${VALUE}`, packSnorm(VALUE)),
  unpack4x8unorm: helper(
    '_unpack4x8unorm',
    'highp vec4',
    `highp uint ${VALUE}`,
    unpackUnorm(VALUE),
  ),
  unpack4x8snorm: helper(
    '_unpack4x8snorm',
    'highp vec4',
    `highp uint ${VALUE}`,
    unpackSnorm(VALUE),
  ),
  ldexp: { fn: '_ldexp', def: LDEXP_TYPES.map(ldexpDef).join('\n\n') },
  quantizeToF16Vec2: quantizeHelper(2),
  quantizeToF16Vec3: quantizeHelper(3),
  quantizeToF16Vec4: quantizeHelper(4),
};

export function ldexpHelperDefs(valueTypes: Iterable<ShaderType>): string[] {
  const widths = new Set<number>();
  for (const t of valueTypes) widths.add(t.kind === 'vec' ? t.n : 1);
  return LDEXP_TYPES.flatMap((types, i) => (widths.has(i + 1) ? [ldexpDef(types)] : []));
}

const renamed = (wgsl: string, glsl: string): { readonly wgsl: Text; readonly glsl: Text } => ({
  wgsl: (a) => `${wgsl}(${join(a)})`,
  glsl: (a) => `${glsl}(${join(a)})`,
});

export const BIT_FORMAT_SPELLINGS = {
  pack2x16float: renamed('pack2x16float', 'packHalf2x16'),
  unpack2x16float: renamed('unpack2x16float', 'unpackHalf2x16'),
  pack2x16unorm: renamed('pack2x16unorm', 'packUnorm2x16'),
  unpack2x16unorm: renamed('unpack2x16unorm', 'unpackUnorm2x16'),
  pack2x16snorm: renamed('pack2x16snorm', 'packSnorm2x16'),
  unpack2x16snorm: renamed('unpack2x16snorm', 'unpackSnorm2x16'),
  pack4x8unorm: renamed('pack4x8unorm', '_pack4x8unorm'),
  pack4x8snorm: renamed('pack4x8snorm', '_pack4x8snorm'),
  unpack4x8unorm: renamed('unpack4x8unorm', '_unpack4x8unorm'),
  unpack4x8snorm: renamed('unpack4x8snorm', '_unpack4x8snorm'),
  ldexp: renamed('ldexp', '_ldexp'),
  quantizeToF16: {
    wgsl: (a: readonly string[]) => `quantizeToF16(${join(a)})`,
    glsl: (a: readonly string[]) => `unpackHalf2x16(packHalf2x16(vec2(${a[0]!}, 0.0))).x`,
  },
  quantizeToF16Vec2: renamed('quantizeToF16', '_quantizeF16'),
  quantizeToF16Vec3: renamed('quantizeToF16', '_quantizeF16'),
  quantizeToF16Vec4: renamed('quantizeToF16', '_quantizeF16'),
};

const IN_CONSTANT: Readonly<Record<string, Text>> = {
  pack4x8unorm: ([v]) => packUnorm(v!),
  pack4x8snorm: ([v]) => packSnorm(v!),
  unpack4x8unorm: ([v]) => unpackUnorm(v!),
  unpack4x8snorm: ([v]) => unpackSnorm(v!),
  ldexp: ([x, e]) => ldexpText(x!, e!),
  quantizeToF16Vec2: ([v]) => quantized(2)(v!),
  quantizeToF16Vec3: ([v]) => quantized(3)(v!),
  quantizeToF16Vec4: ([v]) => quantized(4)(v!),
};

// Why: GLSL ES 3.00 allows no user function in the initializer of a global, and such an initializer holds no call that writes and no texture read.
export const constantSpelling = (name: string, args: readonly string[]): string | undefined =>
  Object.hasOwn(IN_CONSTANT, name) ? IN_CONSTANT[name]!(args) : undefined;
