import type { RhiBuffer } from '../rhi.js';
import type { CpuBuffer } from './buffer.js';

export interface DrawRecord {
  readonly count: number;
  readonly instances: number;
  readonly first: number;
  readonly baseVertex: number;
}

export function readDrawRecord(
  buffer: RhiBuffer,
  byteOffset: number,
  indexed: boolean,
): DrawRecord {
  const b = buffer as CpuBuffer;
  const verb = indexed ? 'drawIndexedIndirect' : 'drawIndirect';
  const words = indexed ? 5 : 4;
  if (byteOffset < 0 || byteOffset % 4 !== 0 || byteOffset + 4 * words > b.size)
    throw new TypeError(
      `${verb}: ${words} words from byte ${byteOffset} do not fit a buffer of ${b.size}.`,
    );
  const dv = new DataView(b.bytes.buffer, b.bytes.byteOffset + byteOffset, 4 * words);
  const firstInstance = dv.getUint32(4 * (words - 1), true);
  if (firstInstance !== 0)
    throw new TypeError(
      `not supported yet on the CPU tier (Rule 11.11): the record gives a first instance of ${firstInstance}.`,
    );
  return {
    count: dv.getUint32(0, true),
    instances: dv.getUint32(4, true),
    first: dv.getUint32(8, true),
    baseVertex: indexed ? dv.getInt32(12, true) : 0,
  };
}
