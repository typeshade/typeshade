export const S3TC = 'WEBGL_compressed_texture_s3tc';
export const S3TC_SRGB = 'WEBGL_compressed_texture_s3tc_srgb';
export const BPTC = 'EXT_texture_compression_bptc';
export const RGTC = 'EXT_texture_compression_rgtc';
export const ETC = 'WEBGL_compressed_texture_etc';
export const ASTC = 'WEBGL_compressed_texture_astc';

export const COMPRESSION_EXTENSIONS: readonly string[] = [S3TC, S3TC_SRGB, BPTC, RGTC, ETC, ASTC];

export interface GlCompressed {
  readonly internal: number;
  readonly extension: string;
}

const FIXED: Readonly<Record<string, GlCompressed>> = {
  'bc1-rgba-unorm': { internal: 0x83f1, extension: S3TC },
  'bc1-rgba-unorm-srgb': { internal: 0x8c4d, extension: S3TC_SRGB },
  'bc2-rgba-unorm': { internal: 0x83f2, extension: S3TC },
  'bc2-rgba-unorm-srgb': { internal: 0x8c4e, extension: S3TC_SRGB },
  'bc3-rgba-unorm': { internal: 0x83f3, extension: S3TC },
  'bc3-rgba-unorm-srgb': { internal: 0x8c4f, extension: S3TC_SRGB },
  'bc4-r-unorm': { internal: 0x8dbb, extension: RGTC },
  'bc4-r-snorm': { internal: 0x8dbc, extension: RGTC },
  'bc5-rg-unorm': { internal: 0x8dbd, extension: RGTC },
  'bc5-rg-snorm': { internal: 0x8dbe, extension: RGTC },
  'bc6h-rgb-ufloat': { internal: 0x8e8f, extension: BPTC },
  'bc6h-rgb-float': { internal: 0x8e8e, extension: BPTC },
  'bc7-rgba-unorm': { internal: 0x8e8c, extension: BPTC },
  'bc7-rgba-unorm-srgb': { internal: 0x8e8d, extension: BPTC },
  'etc2-rgb8unorm': { internal: 0x9274, extension: ETC },
  'etc2-rgb8unorm-srgb': { internal: 0x9275, extension: ETC },
  'etc2-rgb8a1unorm': { internal: 0x9276, extension: ETC },
  'etc2-rgb8a1unorm-srgb': { internal: 0x9277, extension: ETC },
  'etc2-rgba8unorm': { internal: 0x9278, extension: ETC },
  'etc2-rgba8unorm-srgb': { internal: 0x9279, extension: ETC },
  'eac-r11unorm': { internal: 0x9270, extension: ETC },
  'eac-r11snorm': { internal: 0x9271, extension: ETC },
  'eac-rg11unorm': { internal: 0x9272, extension: ETC },
  'eac-rg11snorm': { internal: 0x9273, extension: ETC },
};

const ASTC_ORDER = [
  '4x4',
  '5x4',
  '5x5',
  '6x5',
  '6x6',
  '8x5',
  '8x6',
  '8x8',
  '10x5',
  '10x6',
  '10x8',
  '10x10',
  '12x10',
  '12x12',
];

const BY_NAME: ReadonlyMap<string, GlCompressed> = new Map([
  ...Object.entries(FIXED),
  ...ASTC_ORDER.flatMap((size, k): [string, GlCompressed][] => [
    [`astc-${size}-unorm`, { internal: 0x93b0 + k, extension: ASTC }],
    [`astc-${size}-unorm-srgb`, { internal: 0x93d0 + k, extension: ASTC }],
  ]),
]);

export const glCompressedOf = (name: string): GlCompressed | undefined => BY_NAME.get(name);
