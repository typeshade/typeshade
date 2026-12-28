import type { RhiDevice } from '../rhi.js';
import { FAMILIES, FEATURE, type CompressedFormat, type CompressionFamily } from './formats.js';

type Holder = Pick<RhiDevice, 'caps'>;

const namesOf = (device: Holder, family: CompressionFamily): readonly string[] =>
  device.caps.compressionNames?.ofFamily(family) ?? [FEATURE[family]];

export function heldFamilies(device: Holder): readonly CompressionFamily[] {
  return Object.freeze(
    FAMILIES.filter((family) => namesOf(device, family).every((n) => device.caps.hasFeature(n))),
  );
}

export function holdsFormat(device: Holder, format: CompressedFormat): boolean {
  const names = device.caps.compressionNames?.ofFormat(format.name) ?? [FEATURE[format.family]];
  return names.every((n) => device.caps.hasFeature(n));
}
