// Verifies: Rule 3.2
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function face(program: string) {
  const source = `"use typeshade";\n${program}`;
  bothTake(source, { allowedWarnings: ['TS8070'] });
  const f = hostFace(source, { fileName: '/app/a.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return f as Required<typeof f>;
}

async function load(code: string): Promise<Record<string, (...a: unknown[]) => unknown>> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-hidden-names-'));
  dirs.push(dir);
  const file = join(dir, 'a.shade.mjs');
  writeFileSync(file, code);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
    string,
    (...a: unknown[]) => unknown
  >;
}

const READS_G = 'let G = 7.;\nfunction d(x: f32 = G): f32 { return x; }\n';

describe('the host reads a parameter named like a module variable as it is written', () => {
  it('and a call fills its default, while the function still reads the variable', async () => {
    const { view, code } = face(
      `${READS_G}export function f(G: f32 = 2.): f32 { return d() + G * 10.; }`,
    );
    expect(view).toContain('export declare function f(G?: f32): f32;');
    const { f } = await load(code);
    expect(f!()).toBe(27);
    expect(f!(3)).toBe(37);
  });

  it('and a default that a call does not fill is named so in the comment and in the error', async () => {
    const { view, code } = face(`${READS_G}function e(): f32 { return 4.; }
export function f(G: f32 = e()): f32 { return d() + G * 10.; }`);
    expect(view).toContain('/** "G" has a default that reads a binding or calls a function');
    const { f } = await load(code);
    expect(() => f!()).toThrow('"G"');
    expect(() => f!()).not.toThrow('G_1');
  });

  it('and a parameter that holds an object has its declared type', () => {
    const { view } = face(`${READS_G}export class P { a: f32 = 1.; }
export function f(G: P): f32 { return d() + G.a; }`);
    expect(view).toContain('export declare function f(G: P): f32;');
  });

  it('and the reason for a parameter that the function writes names it', () => {
    const { view } = face(`${READS_G}class Cell { v: f32 = 0.; }
export function f(G: Cell): void { G.v += d(); }`);
    expect(view).toContain(`parameter "G" is the caller's object`);
  });

  it('and so does a constructor, whose field initializers read the variable', async () => {
    const { view, code } = face(`let G = 7.;
export class C { s: f32 = G; r: f32; constructor(G: f32) { this.r = G; } }`);
    expect(view).toContain('constructor(G: f32);');
    const { C } = (await load(code)) as unknown as {
      C: new (G?: unknown) => { s: number; r: number };
    };
    const made = new C(3);
    expect([made.s, made.r]).toEqual([7, 3]);
    expect(() => new C('x')).toThrow('"G"');
  });
});

describe('the host reads a module variable that gave way to a parameter as it is written', () => {
  const KERNEL = `function w(v: f32): void { q(v + G); }
function q(v: f32): void {}
export function k(a: array<f32>, out: array<f32>, G: f32): void {
  a.forEach(w);
  for (let i: u32 = 0; i < a.length; i++) { out[i] = a[i] + G; }
}`;

  it('in the reason that a kernel runs on the CPU only', () => {
    const { view, code } = face(`let G = 7.;\n${KERNEL}`);
    expect(code).toContain('var<private> G_module: f32 = 7.0;');
    expect(view).toContain('it reaches "G", which the call does not pass');
  });

  it('and an exported one is refused as a module variable', () => {
    const { exports } = face(`export let G = 7.;\n${KERNEL}`);
    expect(exports.find((e) => e.name === 'G')).toMatchObject({
      kind: 'never',
      reason: expect.stringContaining('it is a module variable'),
    });
  });
});
