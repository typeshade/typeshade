import type { RhiDevice } from '../rhi.js';
import { FAMILIES, FEATURE, type CompressedFormat, type CompressionFamily } from './formats.js';
import { ASTC, BPTC, ETC, RGTC, S3TC, S3TC_SRGB, glCompressedOf } from './gl-internal-formats.js';

type Holder = Pick<RhiDevice, 'backend' | 'caps'>;

const WEBGL2_EXTENSIONS: Readonly<Record<CompressionFamily, readonly string[]>> = {
  bc: [S3TC, S3TC_SRGB, BPTC, RGTC],
  etc2: [ETC],
  astc: [ASTC],
};

const namesOf = (device: Holder, family: CompressionFamily): readonly string[] =>
  device.backend === 'webgl2' ? WEBGL2_EXTENSIONS[family] : [FEATURE[family]];

export function heldFamilies(device: Holder): readonly CompressionFamily[] {
  return Object.freeze(
    FAMILIES.filter((family) => namesOf(device, family).every((n) => device.caps.hasFeature(n))),
  );
}

export function holdsFormat(device: Holder, format: CompressedFormat): boolean {
  const names =
    device.backend === 'webgl2'
      ? [glCompressedOf(format.name)?.extension ?? '']
      : [FEATURE[format.family]];
  return names.every((n) => device.caps.hasFeature(n));
}
