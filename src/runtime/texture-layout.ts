export interface Layout {
  readonly bytes: number;
  readonly floats?: (raw: Uint8Array) => Float32Array;
}

function map(from: ArrayLike<number>, f: (v: number) => number): Float32Array {
  const out = new Float32Array(from.length);
  for (let i = 0; i < from.length; i++) out[i] = f(from[i]!);
  return out;
}

function small(v: number, m: number): number {
  const e = v >> m;
  const f = v & ((1 << m) - 1);
  if (e === 0) return f * 2 ** (-14 - m);
  if (e === 31) return f === 0 ? Infinity : NaN;
  return (1 + f / 2 ** m) * 2 ** (e - 15);
}

const packed = (channels: number, unpack: (word: number) => number[]): Layout => ({
  bytes: 4,
  floats: (raw) => {
    const words = new Uint32Array(raw.buffer);
    const out = new Float32Array(words.length * channels);
    for (let i = 0; i < words.length; i++) out.set(unpack(words[i]!), i * channels);
    return out;
  },
});

const PACKED: Readonly<Record<string, Layout>> = {
  __proto__: null as never,
  rgb10a2uint: { bytes: 4 },
  rgb10a2unorm: packed(4, (w) => [
    (w & 1023) / 1023,
    ((w >>> 10) & 1023) / 1023,
    ((w >>> 20) & 1023) / 1023,
    (w >>> 30) / 3,
  ]),
  rg11b10ufloat: packed(3, (w) => [
    small(w & 2047, 6),
    small((w >>> 11) & 2047, 6),
    small(w >>> 22, 5),
  ]),
  rgb9e5ufloat: packed(3, (w) => {
    const scale = 2 ** ((w >>> 27) - 24);
    return [(w & 511) * scale, ((w >>> 9) & 511) * scale, ((w >>> 18) & 511) * scale];
  }),
};

const NAMED = /^(r|rg|rgba|bgra)(8|16|32)(unorm|snorm|uint|sint|float)(-srgb)?$/;

export function layoutOf(format: string): Layout | undefined {
  const known = PACKED[format];
  if (known !== undefined) return known;
  const named = NAMED.exec(format === 'depth32float' ? 'r32float' : format);
  if (named === null) return undefined;
  const bits = Number(named[2]);
  const kind = named[3];
  const bytes = (named[1]!.length * bits) / 8;
  if (kind === 'uint' || kind === 'sint') return { bytes };
  const snorm = kind === 'snorm';
  const top = 2 ** (bits - (snorm ? 1 : 0)) - 1;
  const decode =
    kind === 'float'
      ? (h: number) => (h & 0x8000 ? -1 : 1) * small(h & 0x7fff, 10)
      : snorm
        ? (v: number) => Math.max(v / top, -1)
        : (v: number) => v / top;
  const View: new (buffer: ArrayBufferLike) => ArrayLike<number> =
    bits === 32
      ? Float32Array
      : bits === 16
        ? snorm
          ? Int16Array
          : Uint16Array
        : snorm
          ? Int8Array
          : Uint8Array;
  return {
    bytes,
    floats: (raw) =>
      bits === 32 ? new Float32Array(raw.buffer) : map(new View(raw.buffer), decode),
  };
}
