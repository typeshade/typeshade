// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bothTake } from '../../../testing/both-halves.js';
import { hostFace } from '../host-face.js';

const RUNTIME = resolve(__dirname, '../../../runtime/host/runtime.ts');
const dir = mkdtempSync(join(tmpdir(), 'typeshade-made-names-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('a function of the author named like a function the host face makes (#3538)', () => {
  it('keeps its name, and the call gives the array', async () => {
    const source = `"use typeshade";
function k__length(n: u32): u32 { return n + u32(1); }
function k__fill(n: u32): u32 { return n + u32(2); }
export function k(n: u32): f32[] {
  const out = new Float32Array(n + u32(1));
  for (let i: u32 = 0; i < out.length; i++) { out[i] = f32(k__fill(i) + k__length(i)); }
  return out;
}
`;
    bothTake(source);
    const face = hostFace(source, { fileName: '/app/m.shade.ts', runtime: RUNTIME });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const file = join(dir, 'm.shade.mjs');
    writeFileSync(file, face.code!);
    const made = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      k: (n: number) => Promise<Float32Array>;
    };
    expect([...(await made.k(2))]).toEqual([3, 5, 7]);
  });
});
