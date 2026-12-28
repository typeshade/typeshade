// Implements: Rule 8.21
import type { CpuValue } from '../cpu-runtime.js';
import { shaderField } from '../host-key.js';
import { setOwnField } from '../own-field.js';
import { flatWidth, matrixFlat, writableList } from './layout.js';
import type { Layout } from './layout-types.js';

export function toCpu(l: Layout, v: unknown, box: boolean): CpuValue {
  switch (l.k) {
    case 's': {
      const x = box ? (v as ArrayLike<number>)[0]! : (v as number);
      return (l.t === 'f32' ? Math.fround(x) : x) as CpuValue;
    }
    case 'v':
    case 'm': {
      const xs = Array.from(v as ArrayLike<number>);
      return (l.k === 'm' || l.t === 'f32' ? xs.map(Math.fround) : xs) as CpuValue;
    }
    case 'a': {
      const flat = l.n === null ? (flatWidth(l.e) ?? matrixFlat(l.e, v)) : undefined;
      if (flat !== undefined) {
        const xs = v as ArrayLike<number>;
        const count = xs.length / flat.n;
        const out: CpuValue[] = [];
        for (let i = 0; i < count; i++) {
          if (flat.n === 1) out.push(xs[i]! as CpuValue);
          else out.push(Array.from({ length: flat.n }, (_, j) => xs[i * flat.n + j]!) as CpuValue);
        }
        return out as unknown as CpuValue;
      }
      return Array.from(v as ArrayLike<unknown>, (x) =>
        toCpu(l.e, x, false),
      ) as unknown as CpuValue;
    }
    case 'o': {
      const o = v as Record<string, unknown>;
      const out: Record<string, CpuValue> = {};
      for (const [name, , fl] of l.f)
        setOwnField(out, shaderField(name), toCpu(fl, o[name], false));
      return out as unknown as CpuValue;
    }
  }
}

export function fromCpu(l: Layout, c: CpuValue, target: unknown, box: boolean): unknown {
  switch (l.k) {
    case 's':
      if (box) {
        (target as { [i: number]: number })[0] = c as number;
        return target;
      }
      return c;
    case 'v':
    case 'm': {
      const xs = c as unknown as number[];
      const out = writableList(target, xs.length);
      if (out === undefined) return [...xs];
      for (let i = 0; i < xs.length; i++) out[i] = xs[i]!;
      return out;
    }
    case 'a': {
      const flat = l.n === null ? (flatWidth(l.e) ?? matrixFlat(l.e, target)) : undefined;
      const els = c as unknown as CpuValue[];
      if (flat !== undefined) {
        const xs = target as { length: number; [i: number]: number };
        const count = xs.length / flat.n;
        for (let i = 0; i < count; i++) {
          if (flat.n === 1) xs[i] = els[i] as number;
          else for (let j = 0; j < flat.n; j++) xs[i * flat.n + j] = (els[i] as number[])[j]!;
        }
        return xs;
      }
      const xs = target as unknown[];
      for (let i = 0; i < xs.length; i++) xs[i] = fromCpu(l.e, els[i]!, xs[i], false);
      return xs;
    }
    case 'o': {
      const o = target as Record<string, unknown>;
      const src = c as unknown as Record<string, CpuValue>;
      for (const [name, , fl] of l.f)
        o[name] = fromCpu(fl, src[shaderField(name)]!, o[name], false);
      return o;
    }
  }
}

export const copy = (v: CpuValue): CpuValue => JSON.parse(JSON.stringify(v)) as CpuValue;
