import type { ComputeProgram } from '../compute-programs.js';

const COUNT = 128;

const CONTRIBUTIONS: readonly number[] = Array.from({ length: COUNT }, (_, i) => {
  const magnitude = (Math.imul(i + 1, 0x5bd1e995) >>> 1) % 0x7fffffff;
  return i % 3 === 0 ? -magnitude - 1 : magnitude;
});

export const TWO_WORD_ORDERS: Readonly<Record<string, readonly number[]>> = {
  'as written': CONTRIBUTIONS,
  permuted: CONTRIBUTIONS.map((_, i) => CONTRIBUTIONS[(i * 37 + 11) % COUNT]!),
  'all negative': CONTRIBUTIONS.map((c) => (c < 0 ? c : -c)),
};

export const twoWords = (contributions: readonly number[]): readonly [number, number] => {
  const sum = BigInt.asUintN(
    64,
    contributions.reduce((total, c) => total + BigInt(c), 0n),
  );
  return [Number(sum & 0xffffffffn), Number(sum >> 32n)];
};

export const TWO_WORD_SOURCE = `"use typeshade";
declare const contributions: storage<array<i32>>;
declare const words: storage<array<atomic<u32>>, "read_write">;
declare const before: storage<array<u32>, "read_write">;
@compute([16]) export function main(gid: builtin<"global_invocation_id">): void {
  const c = contributions[gid.x];
  const low = u32(c);
  const old = atomicAdd(words[0], low);
  const carry = select(u32(0), u32(1), old + low < old);
  const extension = select(u32(0), u32(0xffffffff), c < 0);
  atomicAdd(words[1], extension + carry);
  before[gid.x] = old;
}
`;

export const TWO_WORD_PROGRAMS: Readonly<Record<string, ComputeProgram>> = Object.fromEntries(
  Object.entries(TWO_WORD_ORDERS).map(([order, contributions]) => [
    `a 64-bit sum in two atomic words, contributions ${order}`,
    {
      src: TWO_WORD_SOURCE,
      entry: 'main',
      workgroups: COUNT / 16,
      bindings: () => ({
        contributions: [...contributions],
        words: [0, 0],
        before: new Array<number>(COUNT).fill(0),
      }),
    },
  ]),
);
