export type FormatBinding = 'float' | 'unfilterable-float' | 'depth' | 'sint' | 'uint';

export interface FormatRow {
  readonly binds: readonly FormatBinding[];
  readonly feature?: string;
  readonly float32?: true;
}

const FLOAT: readonly FormatBinding[] = ['float', 'unfilterable-float'];
const UNFILTERABLE: readonly FormatBinding[] = ['unfilterable-float'];
const UINT: readonly FormatBinding[] = ['uint'];
const SINT: readonly FormatBinding[] = ['sint'];
const DEPTH: readonly FormatBinding[] = ['depth', 'unfilterable-float'];

const row = (binds: readonly FormatBinding[], rest: Omit<FormatRow, 'binds'> = {}): FormatRow => ({
  binds,
  ...rest,
});

const core: Record<string, FormatRow> = {};
const add = (names: string, r: FormatRow): void => {
  for (const n of names.split(' ')) core[n] = r;
};

add('r8unorm r8snorm r16float rg8unorm rg8snorm rg16float rgba8unorm rgba8unorm-srgb', row(FLOAT));
add('rgba8snorm bgra8unorm bgra8unorm-srgb rgb9e5ufloat rgb10a2unorm rg11b10ufloat', row(FLOAT));
add('rgba16float', row(FLOAT));
add('r8uint r16uint rg8uint rg16uint rgba8uint rgb10a2uint rg32uint rgba16uint', row(UINT));
add('rgba32uint r32uint stencil8', row(UINT));
add('r8sint r16sint rg8sint rg16sint rgba8sint rg32sint rgba16sint rgba32sint r32sint', row(SINT));
add('r32float rg32float rgba32float', row(UNFILTERABLE, { float32: true }));
add('depth16unorm depth24plus depth24plus-stencil8 depth32float', row(DEPTH));
add('depth32float-stencil8', row(DEPTH, { feature: 'depth32float-stencil8' }));
add(
  'r16unorm r16snorm rg16unorm rg16snorm rgba16unorm rgba16snorm',
  row(FLOAT, { feature: 'texture-formats-tier1' }),
);

const compressed = (names: string[], feature: string): void => {
  for (const n of names) core[n] = row(FLOAT, { feature });
};

compressed(
  [
    'bc1-rgba-unorm',
    'bc2-rgba-unorm',
    'bc3-rgba-unorm',
    'bc7-rgba-unorm',
    'bc1-rgba-unorm-srgb',
    'bc2-rgba-unorm-srgb',
    'bc3-rgba-unorm-srgb',
    'bc7-rgba-unorm-srgb',
    'bc4-r-unorm',
    'bc4-r-snorm',
    'bc5-rg-unorm',
    'bc5-rg-snorm',
    'bc6h-rgb-ufloat',
    'bc6h-rgb-float',
  ],
  'texture-compression-bc',
);
compressed(
  [
    'etc2-rgb8unorm',
    'etc2-rgb8unorm-srgb',
    'etc2-rgb8a1unorm',
    'etc2-rgb8a1unorm-srgb',
    'etc2-rgba8unorm',
    'etc2-rgba8unorm-srgb',
    'eac-r11unorm',
    'eac-r11snorm',
    'eac-rg11unorm',
    'eac-rg11snorm',
  ],
  'texture-compression-etc2',
);
const ASTC_BLOCKS = '4x4 5x4 5x5 6x5 6x6 8x5 8x6 8x8 10x5 10x6 10x8 10x10 12x10 12x12'.split(' ');
compressed(
  ASTC_BLOCKS.flatMap((b) => [`astc-${b}-unorm`, `astc-${b}-unorm-srgb`]),
  'texture-compression-astc',
);

export const TEXTURE_FORMATS: Readonly<Record<string, FormatRow>> = core;
