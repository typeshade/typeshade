export type CompressionFamily = 'bc' | 'etc2' | 'astc';

export type CompressionFeature =
  'texture-compression-bc' | 'texture-compression-etc2' | 'texture-compression-astc';

export interface CompressedFormat {
  readonly name: string;
  readonly family: CompressionFamily;
  readonly blockWidth: number;
  readonly blockHeight: number;
  readonly blockBytes: number;
  readonly feature: CompressionFeature;
}

export const FAMILIES: readonly CompressionFamily[] = ['bc', 'etc2', 'astc'];

export const FEATURE: Readonly<Record<CompressionFamily, CompressionFeature>> = {
  bc: 'texture-compression-bc',
  etc2: 'texture-compression-etc2',
  astc: 'texture-compression-astc',
};

function entry(
  name: string,
  family: CompressionFamily,
  blockWidth: number,
  blockHeight: number,
  blockBytes: number,
): CompressedFormat {
  return { name, family, blockWidth, blockHeight, blockBytes, feature: FEATURE[family] };
}

export const COMPRESSION_FEATURES: readonly string[] = FAMILIES.map((f) => FEATURE[f]);

const withSrgb = (base: string, srgb = `${base}-srgb`): readonly string[] => [base, srgb];

const BC: readonly CompressedFormat[] = [
  ...withSrgb('bc1-rgba-unorm').map((n) => entry(n, 'bc', 4, 4, 8)),
  ...withSrgb('bc2-rgba-unorm').map((n) => entry(n, 'bc', 4, 4, 16)),
  ...withSrgb('bc3-rgba-unorm').map((n) => entry(n, 'bc', 4, 4, 16)),
  entry('bc4-r-unorm', 'bc', 4, 4, 8),
  entry('bc4-r-snorm', 'bc', 4, 4, 8),
  entry('bc5-rg-unorm', 'bc', 4, 4, 16),
  entry('bc5-rg-snorm', 'bc', 4, 4, 16),
  entry('bc6h-rgb-ufloat', 'bc', 4, 4, 16),
  entry('bc6h-rgb-float', 'bc', 4, 4, 16),
  ...withSrgb('bc7-rgba-unorm').map((n) => entry(n, 'bc', 4, 4, 16)),
];

const ETC2: readonly CompressedFormat[] = [
  ...withSrgb('etc2-rgb8unorm').map((n) => entry(n, 'etc2', 4, 4, 8)),
  ...withSrgb('etc2-rgb8a1unorm').map((n) => entry(n, 'etc2', 4, 4, 8)),
  ...withSrgb('etc2-rgba8unorm').map((n) => entry(n, 'etc2', 4, 4, 16)),
  entry('eac-r11unorm', 'etc2', 4, 4, 8),
  entry('eac-r11snorm', 'etc2', 4, 4, 8),
  entry('eac-rg11unorm', 'etc2', 4, 4, 16),
  entry('eac-rg11snorm', 'etc2', 4, 4, 16),
];

const ASTC_BLOCKS: readonly (readonly [number, number])[] = [
  [4, 4],
  [5, 4],
  [5, 5],
  [6, 5],
  [6, 6],
  [8, 5],
  [8, 6],
  [8, 8],
  [10, 5],
  [10, 6],
  [10, 8],
  [10, 10],
  [12, 10],
  [12, 12],
];

const ASTC: readonly CompressedFormat[] = ASTC_BLOCKS.flatMap(([w, h]) =>
  withSrgb(`astc-${w}x${h}-unorm`, `astc-${w}x${h}-unorm-srgb`).map((n) =>
    entry(n, 'astc', w, h, 16),
  ),
);

export const COMPRESSED_FORMATS: readonly CompressedFormat[] = [...BC, ...ETC2, ...ASTC];

const BY_NAME: ReadonlyMap<string, CompressedFormat> = new Map(
  COMPRESSED_FORMATS.map((f) => [f.name, f]),
);

export const compressedFormatOf = (name: string): CompressedFormat | undefined => BY_NAME.get(name);
