// Verifies: Rule 8.20 (docs/language-design.md; traced in reqs/).
// Verifies: Rule 8.21 (docs/language-design.md; traced in reqs/).

import { afterAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ScriptTarget } from 'typescript/ast';
import { ModuleKind, ModuleResolutionKind } from 'typescript/sync';
import { hostFace } from './host-face.js';
import { bothTake } from '../../testing/both-halves.js';
import { tscDiagnostics } from '../../core/testing/tsc-diagnostics.js';
import { array } from '../../runtime.js';

const RUNTIME = resolve(__dirname, '../../runtime/host/runtime.ts');
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SOURCE = `"use typeshade";
const base = 3.;
function helper(): f32 {
  return 5.;
}
export function scale(x: f32, k: f32 = 2): f32 {
  return x * k;
}
export function offset(x: f32, k: f32 = base * 2.): f32 {
  return x + k;
}
export function tint(c: vec3 = vec3(1., 0.5, 0.)): vec3 {
  return c;
}
export function early(a: f32 = 1., b: f32): f32 {
  return a + b;
}
export function gapped(x: f32, k: f32 = helper()): f32 {
  return x + k;
}
export function fillRandom(xs: array<f32>, seed: f32 = 0): void {
  for (let i: u32 = 0; i < xs.length; i++) {
    xs[i] = seed + f32(i);
  }
}
`;

function face() {
  const f = hostFace(SOURCE, { fileName: '/app/terrain.shade.ts', runtime: RUNTIME });
  expect(f.diagnostics.filter((d) => d.category === 'error')).toEqual([]);
  return f as Required<typeof f>;
}

async function load(): Promise<Record<string, (...a: unknown[]) => unknown>> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-default-param-'));
  dirs.push(dir);
  const file = join(dir, 'terrain.shade.mjs');
  writeFileSync(file, face().code);
  return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
    string,
    (...a: unknown[]) => unknown
  >;
}

async function hostCodes(host: string): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-default-view-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'terrain.shade.ts'), SOURCE);
  writeFileSync(join(dir, 'terrain.shade.typeshade.ts'), face().view);
  writeFileSync(join(dir, 'app.ts'), host);
  const diagnostics = await tscDiagnostics([join(dir, 'app.ts')], {
    strict: true,
    noEmit: true,
    target: ScriptTarget.ES2022,
    module: ModuleKind.ESNext,
    moduleResolution: ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    moduleSuffixes: ['.typeshade', ''],
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: [],
  });
  return diagnostics.map((d) => `TS${d.code}`);
}

describe('a host call that omits a trailing parameter that has a default (change 0164)', () => {
  it('is a program both halves take', () => {
    bothTake(SOURCE);
  });

  describe('the declaration', () => {
    const lines = (): string[] => face().view.split('\n');
    const declared = (name: string): string[] =>
      lines().filter((l) => l.startsWith(`export declare function ${name}(`));

    it('marks the trailing defaulted parameter optional in every overload', () => {
      expect(declared('scale')).toEqual(['export declare function scale(x: f32, k?: f32): f32;']);
      expect(declared('offset')).toEqual(['export declare function offset(x: f32, k?: f32): f32;']);
      expect(declared('tint')).toEqual(['export declare function tint(c?: vec3): vec3;']);
      expect(declared('fillRandom')).toEqual([
        'export declare function fillRandom(xs: Float32Array, seed?: f32): Promise<void>;',
        'export declare function fillRandom(xs: Buffer<f32>, seed?: f32 | Buffer<f32>): void;',
        'export declare function fillRandom(xs: Float32Array | Buffer<f32>, seed?: f32 | Buffer<f32>): Promise<void>;',
      ]);
    });

    it('keeps a default before a required parameter required', () => {
      expect(declared('early')).toEqual(['export declare function early(a: f32, b: f32): f32;']);
    });

    it('keeps a default that calls a function required, and says why in the doc comment', () => {
      expect(declared('gapped')).toEqual(['export declare function gapped(x: f32, k: f32): f32;']);
      const sentence =
        '"k" has a default that reads a binding or calls a function, which a host call does not fill yet; pass it.';
      expect(face().view).toContain(`/** ${sentence} */\nexport declare function gapped(`);
    });
  });

  describe('tsc over a host file', () => {
    it('takes a call that omits the argument, passes undefined, or passes a value', async () => {
      const host = `import { fillRandom, scale, offset, tint } from './terrain.shade.ts';
const xs = new Float32Array(4);
await fillRandom(xs);
await fillRandom(xs, 7);
await fillRandom(xs, undefined);
scale(3);
scale(3, undefined);
offset(3);
tint();
tint(undefined);
`;
      expect(await hostCodes(host)).toEqual([]);
    });

    it('still refuses a call that omits a required parameter', async () => {
      const host = `import { scale, early, gapped } from './terrain.shade.ts';
scale();
early(1);
gapped(1);
`;
      expect(await hostCodes(host)).toEqual(['TS2554', 'TS2554', 'TS2554']);
    });
  });

  describe('the call at run time', () => {
    it('fills a constant default for an omitted or undefined argument', async () => {
      const m = await load();
      expect(m.scale!(3)).toBe(6);
      expect(m.scale!(3, undefined)).toBe(6);
      expect(m.scale!(3, 4)).toBe(12);
      expect(m.offset!(1)).toBe(7);
      expect(m.tint!()).toEqual([1, 0.5, 0]);
      expect(m.tint!([0, 0, 1])).toEqual([0, 0, 1]);
    });

    it('runs a kernel function with its default, and with a value', async () => {
      const m = await load();
      const xs = new Float32Array(3);
      await m.fillRandom!(xs);
      expect([...xs]).toEqual([0, 1, 2]);
      await m.fillRandom!(xs, undefined);
      expect([...xs]).toEqual([0, 1, 2]);
      await m.fillRandom!(xs, 7);
      expect([...xs]).toEqual([7, 8, 9]);
    });

    it('runs a kernel function on a Buffer that omits the default', async () => {
      const m = await load();
      const buffer = array(new Float32Array(3).fill(9));
      await m.fillRandom!(buffer);
      expect([...((await buffer.read()) as Float32Array)]).toEqual([0, 1, 2]);
    });

    it('still refuses undefined for a parameter that has no default', async () => {
      const m = await load();
      expect(() => m.scale!(undefined, 2)).toThrow('scale(): parameter "x" (f32): got undefined');
    });

    it('refuses a wrong count, and names a default that a host call does not fill', async () => {
      const m = await load();
      expect(() => m.scale!()).toThrow('scale() takes 1 to 2 arguments; got 0.');
      expect(() => m.scale!(1, 2, 3)).toThrow('scale() takes 1 to 2 arguments; got 3.');
      expect(() => m.early!(1)).toThrow('early() takes 2 arguments; got 1.');
      expect(() => m.gapped!(1)).toThrow(
        'gapped() takes 2 arguments; got 1: "k" has a default that a host call does not fill yet.',
      );
    });
  });
});
