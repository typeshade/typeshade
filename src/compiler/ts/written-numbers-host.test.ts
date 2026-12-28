// Verifies: Rule 5.6 (docs/language-design.md; traced in reqs/).

import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dir = mkdtempSync(join(tmpdir(), 'typeshade-written-numbers-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Host = Record<string, (...a: unknown[]) => unknown>;
let count = 0;

async function hostOf(body: string): Promise<Host> {
  const source = `"use typeshade";\nconst X = 0.7;\n${body}\n`;
  bothTake(source);
  const face = hostFace(source, { fileName: '/app/n.shade.ts', runtime: RUNTIME });
  expect(face.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  const file = join(dir, `n${count++}.shade.mjs`);
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Host;
}

const rounded = Math.fround;
const FOUR = 'floor(Math.cbrt(64.))';
const SIX = 'floor(X / 0.1)';
const SUM = '0.1 * 0.1 + 0.2';

describe('a kernel that a host calls', () => {
  it.each([
    [FOUR, 4],
    [SIX, 6],
    [SUM, 0.1 * 0.1 + 0.2],
  ])('multiplies by %s', async (expr, js) => {
    const host = await hostOf(
      `export function k(xs: array<f32>): void { for (let i: u32 = 0; i < xs.length; i++) { xs[i] = xs[i] * (${expr}); } }`,
    );
    const xs = new Float32Array([1, 2]);
    await host.k!(xs);
    expect([...xs]).toEqual([rounded(js), rounded(2 * rounded(js))]);
  });
});

describe('a default that a host call fills', () => {
  it.each([
    [SUM, 0.1 * 0.1 + 0.2],
    ['X / 0.1', 0.7 / 0.1],
  ])('is %s', async (expr, js) => {
    const host = await hostOf(`export function g(x: f32 = ${expr}): f32 { return x; }`);
    expect(await host.g!()).toBe(rounded(js));
  });

  it('is the part of a vector', async () => {
    const host = await hostOf(`export function g(x: vec2 = vec2(${SUM}, 1.)): f32 { return x.x; }`);
    expect(await host.g!()).toBe(rounded(0.1 * 0.1 + 0.2));
  });
});

describe('a list that a function makes', () => {
  const made = (body: string): string =>
    `export function made(n: u32): u32[] { ${body} return out; }`;
  const SIXTH = 'u32(max(X / 0.1, 0.))';
  const ones = new Array<number>(6).fill(1);

  it.each<[string, string, number, readonly number[]]>([
    ['the value it is filled with', `const out = new Array<u32>(n).fill(${SIXTH});`, 2, [6, 6]],
    ['its length', `const out = new Array<u32>(n * ${SIXTH}).fill(1);`, 1, ones],
    [
      'a name in its length',
      `const c = ${SIXTH} * n; const out = new Array<u32>(c).fill(1);`,
      1,
      ones,
    ],
    [
      'the bound of the loop that pushes',
      `const out: u32[] = []; for (let i: u32 = 0; i < ${SIXTH}; i++) { out.push(1); }`,
      1,
      ones,
    ],
    [
      'the start of the loop that pushes',
      `const out: u32[] = []; for (let i: u32 = ${SIXTH}; i < n; i++) { out.push(1); }`,
      7,
      [1],
    ],
    [
      'the bound of an inner loop that pushes',
      `const out: u32[] = []; for (let i: u32 = 0; i < n; i++) { for (let j: u32 = 0; j < ${SIXTH}; j++) { out.push(1); } }`,
      1,
      ones,
    ],
    [
      'the condition of a push',
      `const out: u32[] = []; for (let i: u32 = 0; i < n; i++) { if (i < ${SIXTH}) { out.push(1); } }`,
      9,
      ones,
    ],
  ])('takes %s from the double', async (_, body, n, want) => {
    const host = await hostOf(made(body));
    expect([...((await host.made!(n)) as Iterable<number>)]).toEqual([...want]);
  });
});
