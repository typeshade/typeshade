// Verifies: Rule 3.2 (docs/language-design.md; traced in reqs/).
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { KernelFace } from '../../../core/host-kernel.js';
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

type Gpu = NonNullable<KernelFace['gpu']>;

function gpuOf(body: string, name: string): Gpu {
  const source = `"use typeshade";\n${body}`;
  bothTake(source);
  const face = hostFace(source, { fileName: '/app/plans.shade.ts', runtime: RUNTIME });
  const found = face.exports!.find((e) => e.kind === 'kernel' && e.name === name);
  return (found as { face: KernelFace }).face.gpu!;
}

function textsOf(gpu: Gpu): string[] {
  const versions = [gpu, gpu.held, gpu.projected].filter((v) => v !== undefined);
  return versions.flatMap((v) =>
    [v.wgsl, v.wgslInteger, v.wgslSubgroup, v.wgslSubgroupInteger].filter((t) => t !== undefined),
  );
}

function entriesOf(gpu: Gpu): string[] {
  const loops = gpu.loops.flatMap((l) => [l.entry, l.reduce?.entry, l.push?.count, l.push?.scan]);
  return [...loops, gpu.finish?.entry].filter((e) => e !== undefined);
}

describe('every plan of a kernel names one thing alike, at any place in its file (#3538)', () => {
  const stores = (name: string, type: string) =>
    `export function ${name}(xs: array<${type}>, o: array<${type}>): ${type} {
  let t = ${type}(0);
  for (let i: u32 = 0; i < xs.length; i++) { t += xs[i]; }
  o[0] = t;
  return t;
}`;
  const pushes = (name: string) =>
    `export function ${name}(xs: array<f32>, list: array<u32>, o: array<f32>) {
  for (let i: u32 = 0; i < xs.length; i++) { if (xs[i] > 2.) { list.push(i); } }
  o[0] = 7.;
}`;
  const projects = (name: string) =>
    `export function ${name}(ps: array<P>, o: array<f32>): void {
  for (let i: u32 = 0; i < ps.length; i++) { o[i] = ps[i].x; }
  o[0] = 7.;
}`;

  it.each([
    ['a push with a store after it', `${stores('f', 'f32')}\n${pushes('f_')}`, 'held'],
    ['a sum of integers', `${stores('f', 'u32')}\n${stores('f_', 'u32')}`, 'wgslSubgroup'],
    ['a sum of doubles', `${stores('f', 'f64')}\n${stores('f_', 'f64')}`, 'wgslInteger'],
    [
      'a projected array',
      `class P { x: f32; y: f32 }\n${stores('f', 'f32')}\n${projects('f_')}`,
      'projected',
    ],
  ])('%s', (_label, body, variant) => {
    const gpu = gpuOf(body, 'f_');
    expect(gpu[variant as keyof Gpu]).toBeDefined();
    const entries = entriesOf(gpu);
    expect(entries.length).toBeGreaterThanOrEqual(2);
    for (const text of textsOf(gpu))
      for (const entry of entries) expect(text).toContain(`fn ${entry}(`);
    for (const v of [gpu, gpu.held]) {
      if (v === undefined) continue;
      for (const b of [v.args, ...(v.words ?? []).map((w) => w.binding)])
        expect(v.wgsl).toContain(`> ${b.name}:`);
    }
  });
});

describe('a host symbol named like a function a kernel call makes (#3538)', () => {
  it.each([
    'declare function k__range0(x: f32): f32;\nexport function other(x: f32): f32 { return k__range0(x); }',
    'declare function k__tail(x: f32): f32;\nexport function other(x: f32): f32 { return k__tail(x); }',
    'declare const k__tail: extern<f32>;\nexport function other(x: f32): f32 { return k__tail * x; }',
  ])('keeps its name beside %s', (host) => {
    const source = `"use typeshade";
${host}
export function k(xs: array<f32>): f32 {
  let t = 0.;
  for (let i: u32 = 0; i < xs.length; i++) { t += xs[i]; }
  return t * 2.;
}
`;
    bothTake(source);
    const face = hostFace(source, { fileName: '/app/host.shade.ts', runtime: RUNTIME });
    expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
    const found = face.exports!.find((e) => e.kind === 'kernel' && e.name === 'k');
    expect(found).toBeDefined();
  });
});
