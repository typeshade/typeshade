import { bitBuiltin } from '../bit-builtins.js';
import { map1 } from '../lanes.js';
import type { Builtin } from '../values.js';

export const integerBuiltins: Record<string, Builtin> = {
  countOneBits: map1((x) => {
    let u = x >>> 0;
    let c = 0;
    while (u !== 0) {
      u &= u - 1;
      c++;
    }
    return c;
  }),
  countLeadingZeros: map1((x) => Math.clz32(x >>> 0)),
  countTrailingZeros: map1((x) => {
    const u = x >>> 0;
    return u === 0 ? 32 : 31 - Math.clz32(u & -u);
  }),
  '~': (x) => bitBuiltin('~', [x], 'u32'),
  reverseBits: (x) => bitBuiltin('reverseBits', [x], 'u32'),
  firstLeadingBit: (x) => bitBuiltin('firstLeadingBit', [x], 'u32'),
  firstTrailingBit: (x) => bitBuiltin('firstTrailingBit', [x], 'u32'),
  extractBits: (e, o, c) => bitBuiltin('extractBits', [e, o, c], 'u32'),
  insertBits: (e, nb, o, c) => bitBuiltin('insertBits', [e, nb, o, c], 'u32'),
  absU: (x) => x,
  // Why: GLSL ES 3.00 leaves int overflow undefined (§4.1.3), so dotI follows WGSL and the
  // measured driver, not a GLSL guarantee.
  dotI: (a, b) => {
    const xs = a as number[];
    const ys = b as number[];
    return xs.reduce((acc, v, i) => (acc + Math.imul(v, ys[i] as number)) | 0, 0);
  },
  dotU: (a, b) => {
    const xs = a as number[];
    const ys = b as number[];
    return xs.reduce((acc, v, i) => (acc + Math.imul(v, ys[i] as number)) >>> 0, 0) >>> 0;
  },
  dot4U8Packed: (a, b) => {
    const x = (a as number) >>> 0;
    const y = (b as number) >>> 0;
    let acc = 0;
    for (const sh of [0, 8, 16, 24]) acc = (acc + ((x >>> sh) & 0xff) * ((y >>> sh) & 0xff)) >>> 0;
    return acc >>> 0;
  },
  dot4I8Packed: (a, b) => {
    const x = (a as number) >>> 0;
    const y = (b as number) >>> 0;
    let acc = 0;
    for (const sh of [0, 8, 16, 24]) {
      const p = Math.imul((((x >>> sh) & 0xff) << 24) >> 24, (((y >>> sh) & 0xff) << 24) >> 24);
      acc = (acc + p) | 0;
    }
    return acc | 0;
  },
};
