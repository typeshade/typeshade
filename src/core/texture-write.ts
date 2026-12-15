import { describe } from './host-entry/layout.js';

export interface TextureShape {
  readonly format: string;
  readonly width: number;
  readonly height: number;
  readonly levels: number;
  readonly layers: number | undefined;
  readonly kind: '3d' | 'multisampled' | undefined;
  readonly texel: number | undefined;
  readonly snormRefused: boolean;
  readonly block?:
    { readonly width: number; readonly height: number; readonly bytes: number } | undefined;
}

export interface TextureTarget {
  readonly layer: number;
  readonly mipLevel: number;
}

export interface TextureRegion extends TextureTarget {
  readonly bytesPerRow: number;
  readonly width: number;
  readonly height: number;
  readonly origin: readonly [number, number];
}

interface TargetOptions {
  readonly layer?: number;
  readonly mipLevel?: number;
}

interface WriteOptions extends TargetOptions {
  readonly origin?: readonly [number, number];
  readonly size?: readonly [number, number];
}

const whole = (n: unknown, min: number): n is number =>
  Number.isSafeInteger(n) && (n as number) >= min;

export const levelSize = (size: number, level: number): number => Math.max(1, size >> level);

export function textureTarget(
  call: string,
  t: TextureShape,
  { layer = 0, mipLevel = 0 }: TargetOptions = {},
): TextureTarget {
  if (t.kind === '3d' && layer !== 0)
    throw new TypeError(
      `${call}(): a layer of a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not ${call === 'write' ? 'write' : 'read'}.`,
    );
  const layers = t.kind === '3d' ? 1 : t.layers;
  if (!whole(layer, 0) || (layers !== undefined && layer >= layers))
    throw new TypeError(
      `${call}(): layer ${String(layer)} is not a whole number from 0${layers === undefined ? '' : ` to ${layers - 1}. This texture has ${layers} layer${layers === 1 ? '' : 's'}`}.`,
    );
  if (!whole(mipLevel, 0) || mipLevel >= t.levels)
    throw new TypeError(
      `${call}(): mipLevel ${String(mipLevel)} is not a whole number from 0 to ${t.levels - 1}. This texture has ${t.levels} mip level${t.levels === 1 ? '' : 's'}.`,
    );
  return { layer, mipLevel };
}

const pairText = (value: unknown): string =>
  Array.isArray(value) && value.length === 2 && value.every((n) => typeof n === 'number')
    ? `[${String(value[0])}, ${String(value[1])}]`
    : describe(value);

function pairOf(
  key: 'origin' | 'size',
  value: readonly [number, number],
  min: number,
): readonly [number, number] {
  if (!Array.isArray(value) || value.length !== 2 || !whole(value[0], min) || !whole(value[1], min))
    throw new TypeError(
      `write(): ${key} takes [x, y] of whole numbers${key === 'size' ? ' of 1 or more' : ''}. Got ${pairText(value)}.`,
    );
  return value;
}

export function planWrite(
  t: TextureShape,
  data: unknown,
  options: WriteOptions = {},
): { readonly bytes: Uint8Array; readonly region: TextureRegion } {
  const { format, texel } = t;
  if (t.kind === '3d')
    throw new TypeError(
      'write(): a 3D texture is not supported yet. A layer of a 3D texture is a depth slice, which this slice does not write.',
    );
  if (t.kind === 'multisampled')
    throw new TypeError('write(): a multisampled texture is drawn into, not written.');
  if (format === 'depth32float')
    throw new TypeError(
      `write() cannot write a ${format} texture. It writes the uncompressed colour formats.`,
    );
  if (texel === undefined && t.block === undefined)
    throw new TypeError(
      `write(): a ${format} texture is not supported yet, as it has no byte layout here (Rule 11.11). It writes the uncompressed colour formats.`,
    );
  if (t.snormRefused)
    throw new TypeError(
      `write(): a ${format} texture is not supported yet on the WebGL2 tier, as a target, a read-back or a write (Rule 11.11).`,
    );
  if (!ArrayBuffer.isView(data))
    throw new TypeError(`write() takes bytes: a typed array or a DataView. Got ${describe(data)}.`);
  const target = textureTarget('write', t, options);
  const [x, y] = pairOf('origin', options.origin ?? [0, 0], 0);
  const lw = levelSize(t.width, target.mipLevel);
  const lh = levelSize(t.height, target.mipLevel);
  const [w, h] = options.size === undefined ? [lw - x, lh - y] : pairOf('size', options.size, 1);
  if (x + w > lw || y + h > lh || w < 1 || h < 1)
    throw new TypeError(
      `write(): the region ${x}, ${y}, ${w} × ${h} is outside level ${target.mipLevel}, which is ${lw} × ${lh}.`,
    );
  if (t.block !== undefined) return writeBlocks(t, t.block, data, target, { x, y, w, h, lw, lh });
  const row = w * texel!;
  if (data.byteLength !== row * h)
    throw new TypeError(
      `write(): a ${w} × ${h} region of a ${format} texture takes ${row * h} bytes, ${h} rows of ${row}. Got ${data.byteLength}.`,
    );
  return {
    bytes: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    region: { ...target, bytesPerRow: row, width: w, height: h, origin: [x, y] },
  };
}

interface Region {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly lw: number;
  readonly lh: number;
}

function writeBlocks(
  t: TextureShape,
  block: NonNullable<TextureShape['block']>,
  data: ArrayBufferView,
  target: TextureTarget,
  { x, y, w, h, lw, lh }: Region,
): { readonly bytes: Uint8Array; readonly region: TextureRegion } {
  const { width: bw, height: bh, bytes: blockBytes } = block;
  if (
    x % bw !== 0 ||
    y % bh !== 0 ||
    (w % bw !== 0 && x + w !== lw) ||
    (h % bh !== 0 && y + h !== lh)
  )
    throw new TypeError(
      `write(): ${/^[aeiou]/.test(t.format) ? 'an' : 'a'} ${t.format} texture is written in blocks of ${bw} × ${bh}. The region ${x}, ${y}, ${w} × ${h} cuts a block.`,
    );
  const cols = Math.ceil(w / bw);
  const rows = Math.ceil(h / bh);
  const bytes = rows * cols * blockBytes;
  if (data.byteLength !== bytes)
    throw new TypeError(
      `write(): the region takes ${bytes} bytes: ${rows} rows of ${cols} blocks of ${blockBytes} bytes. Got ${data.byteLength}.`,
    );
  return {
    bytes: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    region: { ...target, bytesPerRow: cols * blockBytes, width: w, height: h, origin: [x, y] },
  };
}
