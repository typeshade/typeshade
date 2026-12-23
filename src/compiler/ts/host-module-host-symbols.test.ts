// Verifies: Rule 8.20, Rule 8.24

import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bothTake } from '../../testing/both-halves.js';
import { hostFace } from './host-face.js';

const RUNTIME = fileURLToPath(new URL('../../runtime-internal.ts', import.meta.url));

const LIB = `"use typeshade";
/** The gain. */
export declare const u_gain: extern<f32>;
`;

const SCENE = `"use typeshade";
import { u_gain } from "./lib.shade";
export declare function hostProject(p: f32): f32;
declare const xs: storage<array<f32>, "read_write">;

export function helper(x: f32): f32 { return hostProject(x); }
export function plain(x: f32): f32 { return x * 2.; }
export function kern(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = hostProject(a[i]); } }
export function free(a: array<f32>) { for (let i = 0; i < a.length; i++) { a[i] = a[i] * 2.; } }
export class C { v: f32 = 1.; go(): f32 { return hostProject(this.v); } ok(): f32 { return this.v; } }
@compute([1]) export function main() { xs[0] = helper(1.) * u_gain; }
@fragment export function fs(): location<0, vec4> { return vec4(u_gain); }
`;

const readDocument = (path: string): string | undefined =>
  path.endsWith('lib.shade.ts') ? LIB : path.endsWith('scene.shade.ts') ? SCENE : undefined;

const face = hostFace(SCENE, {
  fileName: '/app/scene.shade.ts',
  runtime: RUNTIME,
  readDocument,
});

const LIBRARY = 'Backend emit failed: the module needs host symbols (h)';

const REFUSED =
  '"scene.shade.ts" needs hostProject and u_gain, which the host\'s shader text supplies. ' +
  'typeshade/runtime does not take host shader text yet: join the text of emitGlslFragment() ' +
  'or compile() with yours in the build.';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

interface Imported {
  readonly default: { readonly requires: readonly { readonly name: string }[] };
  plain(x: number): number;
  free(a: Float32Array): Promise<void>;
  main(bindings: object, workgroups: number): Promise<void>;
  fs(target: object, bindings: object): Promise<void>;
}

async function imported(): Promise<Imported> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-host-symbols-'));
  dirs.push(dir);
  const file = join(dir, 'scene.shade.mjs');
  writeFileSync(file, face.code!);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Imported;
}

describe('a build of a module with a host symbol (D8)', () => {
  it('writes the module and names each symbol at its own file and line', () => {
    expect(face.code).toBeDefined();
    const notes = face.diagnostics.filter((d) => d.category === 'message');
    expect(notes.map((d) => [d.category, d.fileName, d.line, d.message])).toEqual([
      [
        'message',
        '/app/scene.shade.ts',
        3,
        'The host\'s shader text supplies the function "hostProject", so typeshade/runtime does not load this module.',
      ],
      [
        'message',
        '/app/lib.shade.ts',
        3,
        'The host\'s shader text supplies the global "u_gain", so typeshade/runtime does not load this module.',
      ],
    ]);
  });

  it('keeps the host view: never for what reaches a symbol, the type of an entry', () => {
    const view = face.view!;
    for (const name of ['helper', 'kern', 'hostProject'])
      expect(view).toContain(`export declare const ${name}: never;`);
    expect(view).toContain('go: never;');
    expect(view).toContain('ok(): f32;');
    expect(view).toContain('export declare function plain(x: f32): f32;');
    expect(view).toContain('export declare function main(');
    expect(view).toContain('export declare function fs(');
  });

  it('imports with no error, and refuses each entry when it is called', async () => {
    const m = await imported();
    expect(m.plain(2)).toBe(4);
    expect(m.default.requires.map((r) => r.name)).toEqual(['hostProject', 'u_gain']);
    await expect(m.main({ xs: new Float32Array(1) }, 1)).rejects.toThrow(new TypeError(REFUSED));
    await expect(m.fs({}, {})).rejects.toThrow(REFUSED);
  });

  it('runs a kernel that reaches no host symbol', async () => {
    const m = await imported();
    const a = new Float32Array([1, 2]);
    await m.free(a);
    expect([...a]).toEqual([2, 4]);
  });
});

describe('both halves of a module with a host symbol', () => {
  it('take the declaration and the hover says who supplies it', () => {
    const source = `"use typeshade";
declare function h(x: f32): f32;
export function f(x: f32): f32 { return h(x); }
`;
    const halves = bothTake(source, { allowedWarnings: [LIBRARY] });
    expect(halves.hover('h(x:')).toContain('supplied by the host');
  });
});
