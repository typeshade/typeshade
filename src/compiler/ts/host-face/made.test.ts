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

async function calls(body: string): Promise<Record<string, (...args: unknown[]) => unknown>> {
  const source = `"use typeshade";\n${body}`;
  bothTake(source);
  const face = hostFace(source, { fileName: '/app/two.shade.ts', runtime: RUNTIME });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const file = join(dir, `two${String(files++)}.shade.mjs`);
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
    string,
    (...args: unknown[]) => unknown
  >;
}
let files = 0;

describe('two kernels of one file that would make one host function name (#3538)', () => {
  const sum = (name: string, xs: string, factor: string) =>
    `export function ${name}(${xs}: array<f32>): f32 {
  let t = 0.;
  for (let i: u32 = 0; i < ${xs}.length; i++) { t += ${xs}[i]; }
  return t * ${factor};
}`;

  it('gives each kernel its own function of the result', async () => {
    const made = await calls(`const k__tail: f32 = 1.;
const k___tail: f32 = 1.;
${sum('k', 'xs', '(k__tail * 2.)')}
${sum('k_', 'xs', '(k___tail * 100.)')}`);
    const xs = Float32Array.of(1, 2, 3);
    expect([await made['k']!(xs), await made['k_']!(xs)]).toEqual([12, 600]);
  });

  it('does so for a kernel that reads a Map, too', async () => {
    const kernel = (name: string, factor: string) =>
      `export function ${name}(xs: array<u32>, m: Map<u32, f32>): f32 {
  let t = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { t += m.has(xs[i]) ? m.get(xs[i])! : 0.; }
  return t * ${factor};
}`;
    const made = await calls(`const k__tail: f32 = 1.;
const k___tail: f32 = 1.;
${kernel('k', '(k__tail * 2.)')}
${kernel('k_', '(k___tail * 100.)')}`);
    const args = [
      Uint32Array.of(1, 2),
      new Map([
        [1, 5],
        [2, 1],
      ]),
    ] as const;
    expect([await made['k']!(...args), await made['k_']!(...args)]).toEqual([12, 600]);
  });

  it('does so for the functions of a made array', async () => {
    const kernel = (name: string, add: string) =>
      `export function ${name}(n: u32): f32[] {
  const out = new Float32Array(n);
  for (let i: u32 = 0; i < out.length; i++) { out[i] = f32(i) + ${add}; }
  return out;
}`;
    const made = await calls(`const k__length: f32 = 1.;
const k___length: f32 = 10.;
${kernel('k', 'k__length')}
${kernel('k_', 'k___length')}`);
    expect([...((await made['k']!(2)) as Float32Array)]).toEqual([1, 2]);
    expect([...((await made['k_']!(3)) as Float32Array)]).toEqual([10, 11, 12]);
  });

  it('builds a kernel that the file exports under a second name', async () => {
    const made = await calls(`${sum('k', 'xs', '2.')}\nexport { k as j };`);
    const xs = Float32Array.of(1, 2, 3);
    expect([await made['k']!(xs), await made['j']!(xs)]).toEqual([12, 12]);
  });
});
