import type { CompressionFamily } from '../compressed/formats.js';
import {
  ASTC,
  BPTC,
  ETC,
  RGTC,
  S3TC,
  S3TC_SRGB,
  glCompressedOf,
} from '../compressed/gl-internal-formats.js';

const EXTENSIONS: Readonly<Record<CompressionFamily, readonly string[]>> = {
  bc: [S3TC, S3TC_SRGB, BPTC, RGTC],
  etc2: [ETC],
  astc: [ASTC],
};

export const compressionNames = {
  ofFamily: (family: CompressionFamily): readonly string[] => EXTENSIONS[family],
  ofFormat: (format: string): readonly string[] => [glCompressedOf(format)?.extension ?? ''],
};
