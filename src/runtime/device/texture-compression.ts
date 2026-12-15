import { article } from '../../rhi/compressed/blocks.js';
import {
  COMPRESSED_FORMATS,
  compressedFormatOf,
  type CompressionFamily,
} from '../../rhi/compressed/formats.js';
import { heldFamilies, holdsFormat } from '../../rhi/compressed/held.js';
import type { RhiDevice } from '../../rhi/rhi.js';
import { madeByDevice } from '../compressed-texture.js';
import type { TextureOptions } from '../resources.js';
import type { Runtime } from '../runtime.js';

export interface CompressionReport {
  readonly rhi: RhiDevice;
  readonly families: readonly CompressionFamily[];
}

export function compressionOf(runtime: Runtime): CompressionReport {
  const { rhi } = runtime as unknown as { readonly rhi: RhiDevice };
  return { rhi, families: heldFamilies(rhi) };
}

const joined = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;

function heldText(rhi: RhiDevice): string {
  const families = heldFamilies(rhi);
  const part = families.includes('bc')
    ? []
    : COMPRESSED_FORMATS.filter((f) => f.family === 'bc' && holdsFormat(rhi, f)).map((f) => f.name);
  const held = [...families, ...(part.length === 0 ? [] : [`part of bc (${part.join(', ')})`])];
  return held.length === 0 ? 'It holds no compressed format.' : `It holds ${joined(held)}.`;
}

export function checkCompressedTexture(options: TextureOptions, rhiOf: () => RhiDevice): void {
  const { format: name, size, storage, sampleCount, dimension } = options;
  const format = compressedFormatOf(name);
  if (format === undefined) return;
  const rhi = rhiOf();
  if (!holdsFormat(rhi, format)) {
    throw new TypeError(
      `texture(): ${name} is not supported yet on this device (Rule 11.11). ${heldText(rhi)}`,
    );
  }
  const { blockWidth: bw, blockHeight: bh } = format;
  const a = `${article(name)} ${name}`;
  if (size[0] % bw !== 0 || size[1] % bh !== 0)
    throw new TypeError(
      `texture(): ${a} texture takes a size in multiples of ${bw} × ${bh}. Got ${size[0]} × ${size[1]}.`,
    );
  const key =
    storage === true
      ? 'storage'
      : (sampleCount ?? 1) > 1
        ? 'sampleCount'
        : dimension === '3d'
          ? 'dimension'
          : undefined;
  if (key !== undefined)
    throw new TypeError(`texture(): ${a} texture is sampled only. It takes no ${key}.`);
}

export function madeOnDevice<T>(options: object, make: () => T): T {
  madeByDevice.add(options);
  try {
    return make();
  } finally {
    madeByDevice.delete(options);
  }
}
