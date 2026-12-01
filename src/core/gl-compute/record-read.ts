import { readBack, type Rect } from './read-back.js';
import type { RunState } from './run-state.js';

async function readTexels(
  s: RunState,
  t0: number,
  t1: number,
  take: (i: number, data: Uint32Array, at: number) => void,
): Promise<void> {
  const per = (t1 - t0) * 4;
  const rects: Rect[] = [];
  const firsts: number[] = [];
  for (const c of s.chunks) {
    for (let l = 0; l < c.layers; l++) {
      rects.push({
        tex: c.tex,
        layer: l,
        x: t0,
        w: t1 - t0,
        h: Math.min(s.LH, c.count - l * s.LH),
      });
      firsts.push(c.base + l * s.LH);
    }
  }
  const data = await readBack(s.gl, s.readFbo, s.packBuffer, rects);
  let at = 0;
  rects.forEach((r, k) => {
    for (let row = 0; row < r.h; row++, at += per) take(firsts[k]! + row, data, at);
  });
}

export async function readRecords(s: RunState): Promise<void> {
  const { p, n, active, pcs, counts, requests, early } = s;
  const head = Math.ceil((p.keysAt + 3) / 4);
  const req = requests.length > 0;
  await readTexels(s, 0, head, (i, px, at) => {
    if (active[i] === 0) return;
    pcs[i] = px[at + p.pcWord]!;
    counts[i] = px[at + p.countWord]!;
    if (req) {
      requests[i * 3] = px[at + p.requestAt]!;
      requests[i * 3 + 1] = px[at + p.requestAt + 1]!;
      requests[i * 3 + 2] = px[at + p.requestAt + 2]!;
    }
    early[i * 3] = px[at + p.keysAt]!;
    early[i * 3 + 1] = px[at + p.keysAt + 1]!;
    early[i * 3 + 2] = px[at + p.keysAt + 2]!;
  });
  s.slots = 0;
  for (let i = 0; i < n; i++) if (counts[i]! > s.slots) s.slots = counts[i]!;
  const slots = s.slots;
  if (slots === 0) return;
  if (s.keys.length < n * slots) s.keys = new Uint32Array(n * slots);
  const keys = s.keys;
  const k3 = Math.min(3, slots);
  for (let i = 0; i < n; i++) for (let k = 0; k < k3; k++) keys[i * slots + k] = early[i * 3 + k]!;
  const last = Math.ceil((p.keysAt + slots) / 4);
  if (last > head)
    await readTexels(s, head, last, (i, px, at) => {
      if (active[i] === 0) return;
      for (let k = 3; k < slots; k++) keys[i * slots + k] = px[at + p.keysAt + k - head * 4]!;
    });
}
