// The words of a value of the emulated double: where each lies in the emitted text, and its bits.

import type { ShaderType } from '../../src/core/ir/index.js';
import {
  areNormalized,
  fromWords,
  toWords,
  vec64,
  type Value,
} from '../../src/core/testing/f64-forms/form.js';

export type Scalar = 'f32' | 'i32' | 'u32' | 'bool';
interface Lane {
  readonly path: string;
  readonly scalar: Scalar;
}

export const upTo = (n: number): readonly number[] => Array.from({ length: n }, (_, i) => i);

/** The lanes of a value of type `t` in the emitted text, in the order of its words. */
export function lanesOf(t: ShaderType, path = ''): readonly Lane[] {
  const floats = (paths: readonly string[]): readonly Lane[] =>
    paths.map((lane) => ({ path: `${path}${lane}`, scalar: 'f32' }));
  if (t.kind === 'f64') return floats(['[0]', '[1]']);
  if (t.kind === 'vec64')
    return floats(
      ['.hi', '.lo'].flatMap((plane) => upTo(t.n).map((i) => `${plane}[${String(i)}]`)),
    );
  if (t.kind === 'mat')
    return upTo(t.cols).flatMap((c) =>
      t.elem === 'f64'
        ? lanesOf(vec64(t.rows), `${path}.c${String(c)}`)
        : floats(upTo(t.rows).map((r) => `[${String(c)}][${String(r)}]`)),
    );
  if (t.kind === 'vec')
    return upTo(t.n).map((i) => ({ path: `${path}[${String(i)}]`, scalar: t.elem }));
  if (t.kind !== 'scalar') throw new Error(`f64 arm: no words for ${t.kind}`);
  return [{ path, scalar: t.scalar as Scalar }];
}

const one = new DataView(new ArrayBuffer(4));
const wordOf = (x: number, scalar: Scalar): number => {
  if (scalar === 'f32') one.setFloat32(0, x);
  else if (scalar === 'i32') one.setInt32(0, x);
  else one.setUint32(0, x);
  return one.getUint32(0);
};
const numberOf = (word: number, scalar: Scalar): number => {
  one.setUint32(0, word);
  return scalar === 'f32' ? one.getFloat32(0) : scalar === 'i32' ? one.getInt32(0) : word;
};

const flat = (words: unknown): readonly number[] =>
  typeof words === 'object' && words !== null
    ? (Array.isArray(words) ? words : Object.values(words)).flatMap(flat)
    : [Number(words)];

export const wordsOf = (t: ShaderType, value: Value): readonly number[] => {
  const lanes = lanesOf(t);
  return flat(toWords(t, value)).map((x, i) => wordOf(x, lanes[i]!.scalar));
};

/** The lanes of a value as `fromWords` takes them. */
function nested(t: ShaderType, lanes: readonly number[]): unknown {
  if (t.kind === 'vec64') return { hi: lanes.slice(0, t.n), lo: lanes.slice(t.n) };
  if (t.kind !== 'mat' || t.elem !== 'f64') return lanes;
  const column = 2 * t.rows;
  return Object.fromEntries(
    upTo(t.cols).map((c) => [
      `c${String(c)}`,
      nested(vec64(t.rows), lanes.slice(column * c, column * (c + 1))),
    ]),
  );
}

/** The value that the words of a type hold, and whether each pair among them is normalized. */
export function valueOf(
  t: ShaderType,
  words: readonly number[],
): { readonly value: readonly number[]; readonly isNormalized: boolean } {
  const lanes = nested(
    t,
    lanesOf(t).map(({ scalar }, i) => numberOf(words[i]!, scalar)),
  );
  return { value: fromWords(t, lanes), isNormalized: areNormalized(t, lanes) };
}
