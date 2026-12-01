// ═══ What a WebGPU readback costs on the host: copy the mapped range, or read it in place ═══
//
// A readback maps a staging buffer and fills the caller's value from it. The old path copied the
// whole mapped range into a new ArrayBuffer (`getMappedRange().slice(0)`), unmapped, and then
// `readInto` copied that into the host value: two copies and a temporary of the full size. The new
// path runs `readInto` on the mapped range before `unmap()`: one copy.
//
// Node has no WebGPU device, so this script simulates `getMappedRange()` with a plain ArrayBuffer
// of the staging size. It times the host side only: the map, the GPU copy and the unmap are not
// measured, and a real mapped range may be slower to read than a heap ArrayBuffer.
//
//   bun scripts/readback-bench.ts [elements] [repetitions]
//
// Each row is a median of the repetitions, after a warm-up. The spread is printed beside it. The
// script is not a CI gate: a timing depends on the machine it runs on.

import { readInto, type Layout } from '../src/core/host-entry.js';

const n = Number(process.argv[2] ?? 1_000_000);
const reps = Number(process.argv[3] ?? 15);

const f32Layout: Layout = { k: 'a', n: null, st: 4, e: { k: 's', t: 'f32' } };
const vec3: Layout = { k: 'v', n: 3, t: 'f32' };
const structLayout: Layout = {
  k: 'a',
  n: null,
  st: 32,
  e: {
    k: 'o',
    f: [
      ['a', 0, vec3],
      ['b', 16, vec3],
      ['c', 28, { k: 's', t: 'f32' }],
    ],
    sz: 32,
  },
};

interface Case {
  readonly name: string;
  readonly layout: Layout;
  readonly size: number;
  readonly fresh: () => unknown;
}

const cases: Case[] = [
  {
    name: `${n} x f32 (bulk path)`,
    layout: f32Layout,
    size: 4 * n,
    fresh: () => new Float32Array(n),
  },
  {
    name: `${n} x struct {vec3, vec3, f32}`,
    layout: structLayout,
    size: 32 * n,
    fresh: () => Array.from({ length: n }, () => ({ a: [0, 0, 0], b: [0, 0, 0], c: 0 })),
  },
];

function time(f: () => void): number {
  const t0 = performance.now();
  f();
  return performance.now() - t0;
}

function summary(samples: number[]): string {
  const s = [...samples].sort((a, b) => a - b);
  const median = s[Math.floor(s.length / 2)]!;
  return `median ${median.toFixed(3).padStart(9)} ms  (min ${s[0]!.toFixed(3)}, max ${s[s.length - 1]!.toFixed(3)})`;
}

console.log(
  `bun ${process.versions.bun}, ${process.platform} ${process.arch}, ${reps} repetitions`,
);
for (const c of cases) {
  const mapped = new ArrayBuffer(c.size);
  const view = new Uint32Array(mapped);
  for (let i = 0; i < view.length; i++) view[i] = (Math.imul(i, 2654435761) >>> 0) & 0x3effffff;
  const target = c.fresh();
  const twoCopies = (): void => {
    const dv = new DataView(mapped.slice(0));
    readInto(dv, 0, c.layout, target);
  };
  const oneCopy = (): void => {
    readInto(new DataView(mapped), 0, c.layout, target);
  };
  for (const f of [twoCopies, oneCopy]) f();
  const rows: [string, () => void][] = [
    ['slice(0) + readInto', twoCopies],
    ['readInto in place  ', oneCopy],
  ];
  console.log(c.name);
  for (const [label, f] of rows) {
    const samples: number[] = [];
    for (let r = 0; r < reps; r++) samples.push(time(f));
    console.log(`  ${label}  ${summary(samples)}`);
  }
}
