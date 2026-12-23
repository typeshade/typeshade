import { type CpuValue, isArr } from './values.js';

export const TYPED_BIT_BUILTINS: ReadonlySet<string> = new Set([
  '~',
  'reverseBits',
  'firstLeadingBit',
  'firstTrailingBit',
  'extractBits',
  'insertBits',
]);

export const BIT_COUNTS: Readonly<Record<string, (x: number) => number>> = {
  countOneBits: (x) => {
    let u = x >>> 0;
    let c = 0;
    while (u !== 0) {
      u &= u - 1;
      c++;
    }
    return c;
  },
  countLeadingZeros: (x) => Math.clz32(x >>> 0),
  countTrailingZeros: (x) => {
    const u = x >>> 0;
    return u === 0 ? 32 : 31 - Math.clz32(u & -u);
  },
};

const asKind = (v: number, kind: 'u32' | 'i32'): number => (kind === 'i32' ? v | 0 : v >>> 0);

const bitOne = (fn: string, kind: 'u32' | 'i32', x: number, more: number[]): number => {
  const u = x >>> 0;
  switch (fn) {
    case '~':
      return asKind(~u, kind);
    case 'reverseBits': {
      let r = 0;
      for (let i = 0; i < 32; i++) r = ((r << 1) | ((u >>> i) & 1)) >>> 0;
      return asKind(r, kind);
    }
    case 'firstLeadingBit': {
      if (kind === 'i32') {
        const s = x | 0;
        if (s === 0 || s === -1) return -1;
        return 31 - Math.clz32(s < 0 ? ~s : s);
      }
      return u === 0 ? 0xffffffff : 31 - Math.clz32(u);
    }
    case 'firstTrailingBit': {
      if (u === 0) return kind === 'i32' ? -1 : 0xffffffff;
      return 31 - Math.clz32(u & -u);
    }
    case 'extractBits': {
      const o = Math.min(more[0]! >>> 0, 32);
      const c = Math.min(more[1]! >>> 0, 32 - o);
      if (c === 0) return 0;
      const shifted = u >>> o;
      const field = c === 32 ? shifted : shifted & ((2 ** c - 1) >>> 0);
      if (kind === 'i32' && c < 32 && (field >>> (c - 1)) & 1) return (field - 2 ** c) | 0;
      return asKind(field, kind);
    }
    case 'insertBits': {
      const nb = more[0]! >>> 0;
      const o = Math.min(more[1]! >>> 0, 32);
      const c = Math.min(more[2]! >>> 0, 32 - o);
      if (c === 0) return asKind(u, kind);
      const mask = c === 32 ? 0xffffffff : (((2 ** c - 1) >>> 0) << o) >>> 0;
      const r = (((nb << o) >>> 0) & mask) | (u & ~mask);
      return asKind(r >>> 0, kind);
    }
  }
  throw new Error(`typeshade/cpu: unknown bit builtin ${fn}`);
};

export function bitBuiltin(fn: string, args: readonly CpuValue[], kind: 'u32' | 'i32'): CpuValue {
  const x = args[0]!;
  const rest = args.slice(1);
  const at = (v: CpuValue, i: number): number => (isArr(v) ? (v[i] as number) : (v as number));
  if (isArr(x)) {
    return (x as number[]).map((v, i) =>
      bitOne(
        fn,
        kind,
        v,
        rest.map((r) => at(r, i)),
      ),
    );
  }
  return bitOne(
    fn,
    kind,
    x as number,
    rest.map((r) => at(r, 0)),
  );
}
