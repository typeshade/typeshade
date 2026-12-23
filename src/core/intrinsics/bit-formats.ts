const join = (args: readonly string[]): string => args.join(', ');

type Text = (args: readonly string[]) => string;

const AXES = ['x', 'y', 'z', 'w'] as const;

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
  pack4x8unorm: {
    wgsl: (a: readonly string[]) => `pack4x8unorm(${join(a)})`,
    glsl: (a: readonly string[]) => packUnorm(a[0]!),
    atomArgs: true as const,
  },
  pack4x8snorm: {
    wgsl: (a: readonly string[]) => `pack4x8snorm(${join(a)})`,
    glsl: (a: readonly string[]) => packSnorm(a[0]!),
    atomArgs: true as const,
  },
  unpack4x8unorm: {
    wgsl: (a: readonly string[]) => `unpack4x8unorm(${join(a)})`,
    glsl: (a: readonly string[]) => unpackUnorm(a[0]!),
  },
  unpack4x8snorm: {
    wgsl: (a: readonly string[]) => `unpack4x8snorm(${join(a)})`,
    glsl: (a: readonly string[]) => unpackSnorm(a[0]!),
    atomArgs: true as const,
  },
  ldexp: {
    wgsl: (a: readonly string[]) => `ldexp(${join(a)})`,
    glsl: (a: readonly string[]) => ldexpText(a[0]!, a[1]!),
    atomArgs: true as const,
  },
  quantizeToF16: {
    wgsl: (a: readonly string[]) => `quantizeToF16(${join(a)})`,
    glsl: (a: readonly string[]) => `unpackHalf2x16(packHalf2x16(vec2(${a[0]!}, 0.0))).x`,
  },
  quantizeToF16Vec2: {
    wgsl: (a: readonly string[]) => `quantizeToF16(${join(a)})`,
    glsl: (a: readonly string[]) => quantized(2)(a[0]!),
    atomArgs: true as const,
  },
  quantizeToF16Vec3: {
    wgsl: (a: readonly string[]) => `quantizeToF16(${join(a)})`,
    glsl: (a: readonly string[]) => quantized(3)(a[0]!),
    atomArgs: true as const,
  },
  quantizeToF16Vec4: {
    wgsl: (a: readonly string[]) => `quantizeToF16(${join(a)})`,
    glsl: (a: readonly string[]) => quantized(4)(a[0]!),
    atomArgs: true as const,
  },
};
