// Implements: Rule 8.21
import { missingField } from '../host-key.js';
import { holdsField } from '../own-field.js';
import { fixedSize, readLane, readNumber } from './layout-reads.js';
import type { LayoutNumber, Layout } from './layout-types.js';

export class Misfit {
  readonly path: string;
  constructor(
    path: string,
    readonly problem: string,
    lane?: number,
  ) {
    this.path = lane === undefined ? path : `${path}[${lane}]`;
  }
}

const RANGE: Record<'i32' | 'u32', readonly [number, number]> = {
  i32: [-0x80000000, 0x7fffffff],
  u32: [0, 0xffffffff],
};

export function describe(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return `an array of length ${v.length}`;
  if (ArrayBuffer.isView(v)) return `a ${v.constructor.name}`;
  if (typeof v === 'object') return 'an object';
  if (typeof v === 'string') return `the string ${JSON.stringify(v)}`;
  return `${typeof v} ${String(v)}`;
}

function checkNumber(t: LayoutNumber, v: unknown, path: string, lane?: number): number {
  if (typeof v !== 'number') throw new Misfit(path, `got ${describe(v)}`, lane);
  if (t === 'i32' || t === 'u32') {
    const [lo, hi] = RANGE[t];
    if (!Number.isInteger(v) || v < lo || v > hi)
      throw new Misfit(path, `got ${v}, which is not a whole number in the ${t} range`, lane);
  }
  return v;
}

function listOf(v: unknown, n: number, path: string): ArrayLike<unknown> {
  if (typeof v !== 'object' || v === null || typeof (v as { length?: unknown }).length !== 'number')
    throw new Misfit(path, `got ${describe(v)}`);
  const xs = v as ArrayLike<unknown>;
  if (xs.length !== n)
    throw new Misfit(
      path,
      Array.isArray(v) ? `got ${describe(v)}` : `got ${describe(v)} of length ${xs.length}`,
    );
  return xs;
}

const TYPED = {
  f32: Float32Array,
  i32: Int32Array,
  u32: Uint32Array,
  f64: Float64Array,
} as const;

export function flatWidth(e: Layout): { n: number; t: LayoutNumber } | undefined {
  if (e.k === 's') return { n: 1, t: e.t };
  if (e.k === 'v') return { n: e.n, t: e.t };
  return undefined;
}

export function matrixFlat(e: Layout, v: unknown): { n: number; t: LayoutNumber } | undefined {
  return e.k === 'm' && v instanceof Float32Array ? { n: e.c * e.r, t: 'f32' } : undefined;
}

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

export function bulkOf(l: Layout, v: unknown): ArrayBufferView | undefined {
  if (!LITTLE_ENDIAN || l.k !== 'a' || l.n !== null) return undefined;
  const flat = flatWidth(l.e);
  if (flat === undefined || flat.t === 'f64' || l.st !== 4 * flat.n) return undefined;
  if (!(v instanceof TYPED[flat.t]) || (v as ArrayLike<number>).length % flat.n !== 0)
    return undefined;
  return v as ArrayBufferView;
}

export function runtimeCount(l: Layout & { k: 'a' }, v: unknown, path: string): number {
  const flat = flatWidth(l.e) ?? matrixFlat(l.e, v);
  if (flat !== undefined) {
    const Want = TYPED[flat.t];
    if (!(v instanceof Want)) throw new Misfit(path, `got ${describe(v)}, not a ${Want.name}`);
    if (v.length % flat.n !== 0)
      throw new Misfit(
        path,
        `got ${v.length} numbers, which is not a whole number of ${flat.n}-component elements`,
      );
    return v.length / flat.n;
  }
  if (!Array.isArray(v)) throw new Misfit(path, `got ${describe(v)}, not an array`);
  return v.length;
}

export function byteSize(l: Layout, v: unknown, path: string): number {
  if (l.k === 'a' && l.n === null) {
    const count = runtimeCount(l, v, path);
    if (count === 0) throw new Misfit(path, 'got an empty array, which WebGPU cannot bind');
    return count * l.st;
  }
  return fixedSize(l);
}

function writeNumber(dv: DataView, at: number, t: LayoutNumber, x: number): void {
  if (t === 'f64') {
    const hi = Math.fround(x);
    dv.setFloat32(at, hi, true);
    dv.setFloat32(at + 4, Math.fround(x - hi), true);
  } else if (t === 'f32') dv.setFloat32(at, x, true);
  else if (t === 'i32') dv.setInt32(at, x, true);
  else dv.setUint32(at, x, true);
}

function writeLane(dv: DataView, at: number, l: Layout, j: number, x: number): void {
  if (l.k === 'm') {
    dv.setFloat32(at + Math.floor(j / l.r) * l.cs + 4 * (j % l.r), x, true);
    return;
  }
  if (l.k === 'v' && l.t === 'f64') {
    const hi = Math.fround(x);
    dv.setFloat32(at + 4 * j, hi, true);
    dv.setFloat32(at + (l.lo ?? 0) + 4 * j, Math.fround(x - hi), true);
  } else writeNumber(dv, at + 4 * j, (l as { t: LayoutNumber }).t, x);
}

function packField(
  dv: DataView,
  at: number,
  [name, off, fl]: Extract<Layout, { k: 'o' }>['f'][number],
  o: Record<string, unknown>,
  path: string,
): void {
  if (!holdsField(o, name)) throw new Misfit(path, missingField(name));
  pack(dv, at + off, fl, o[name], path);
}

export function pack(
  dv: DataView,
  at: number,
  l: Layout,
  v: unknown,
  path: string,
  box = false,
): void {
  switch (l.k) {
    case 's': {
      const x = box ? unbox(l.t, v, path) : checkNumber(l.t, v, path);
      writeNumber(dv, at, l.t, x);
      return;
    }
    case 'v':
    case 'm': {
      const n = l.k === 'v' ? l.n : l.c * l.r;
      const xs = listOf(v, n, path);
      for (let i = 0; i < n; i++)
        writeLane(dv, at, l, i, checkNumber(l.k === 'v' ? l.t : 'f32', xs[i], path, i));
      return;
    }
    case 'a': {
      const bulk = bulkOf(l, v);
      if (bulk !== undefined && at + bulk.byteLength <= dv.byteLength) {
        new Uint8Array(dv.buffer, dv.byteOffset + at, bulk.byteLength).set(
          new Uint8Array(bulk.buffer, bulk.byteOffset, bulk.byteLength),
        );
        return;
      }
      const flat = l.n === null ? (flatWidth(l.e) ?? matrixFlat(l.e, v)) : undefined;
      if (flat !== undefined) {
        const xs = v as ArrayLike<number>;
        const count = xs.length / flat.n;
        for (let i = 0; i < count; i++)
          for (let j = 0; j < flat.n; j++)
            writeLane(dv, at + i * l.st, l.e, j, xs[i * flat.n + j]!);
        return;
      }
      const xs = l.n === null ? (v as unknown[]) : listOf(v, l.n, path);
      let i = 0;
      try {
        for (; i < xs.length; i++) pack(dv, at + i * l.st, l.e, xs[i], '');
      } catch (err) {
        pack(dv, at + i * l.st, l.e, xs[i], `${path}[${i}]`);
        throw err;
      }
      return;
    }
    case 'o': {
      if (typeof v !== 'object' || v === null || Array.isArray(v))
        throw new Misfit(path, `got ${describe(v)}`);
      const o = v as Record<string, unknown>;
      let e = l.f[0]!;
      try {
        for (e of l.f) packField(dv, at, e, o, '');
      } catch (err) {
        packField(dv, at, e, o, `${path}.${e[0]}`);
        throw err;
      }
      return;
    }
  }
}

function unbox(t: LayoutNumber, v: unknown, path: string): number {
  const Want = TYPED[t];
  if (!(v instanceof Want) || v.length !== 1)
    throw new Misfit(
      path,
      `got ${describe(v)}; a scalar the entry writes is passed as a ${Want.name} of length 1, which the call writes back`,
    );
  return v[0]!;
}

export function readInto(dv: DataView, at: number, l: Layout, target: unknown): unknown {
  switch (l.k) {
    case 's':
      return readNumber(dv, at, l.t);
    case 'v':
    case 'm': {
      const n = l.k === 'v' ? l.n : l.c * l.r;
      const out = writableList(target, n) ?? new Array<number>(n);
      for (let i = 0; i < n; i++) out[i] = readLane(dv, at, l, i);
      return out;
    }
    case 'a': {
      const bulk = bulkOf(l, target);
      if (bulk !== undefined && at + bulk.byteLength <= dv.byteLength) {
        new Uint8Array(bulk.buffer, bulk.byteOffset, bulk.byteLength).set(
          new Uint8Array(dv.buffer, dv.byteOffset + at, bulk.byteLength),
        );
        return target;
      }
      const flat = l.n === null ? (flatWidth(l.e) ?? matrixFlat(l.e, target)) : undefined;
      if (flat !== undefined) {
        const xs = target as { length: number; [i: number]: number };
        const count = xs.length / flat.n;
        for (let i = 0; i < count; i++)
          for (let j = 0; j < flat.n; j++) xs[i * flat.n + j] = readLane(dv, at + i * l.st, l.e, j);
        return xs;
      }
      const xs = target as unknown[];
      for (let i = 0; i < xs.length; i++) xs[i] = readInto(dv, at + i * l.st, l.e, xs[i]);
      return xs;
    }
    case 'o': {
      const o = target as Record<string, unknown>;
      for (const [name, off, fl] of l.f) o[name] = readInto(dv, at + off, fl, o[name]);
      return o;
    }
  }
}

export function writableList(target: unknown, n: number): { [i: number]: number } | undefined {
  if (typeof target !== 'object' || target === null) return undefined;
  const len = (target as { length?: unknown }).length;
  return len === n && !Object.isFrozen(target) ? (target as { [i: number]: number }) : undefined;
}
