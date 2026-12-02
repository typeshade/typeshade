// ═══ The gallery hosts (change 0145, M4.7) ═══
//
// A gallery example whose manifest says `"host": "run"` has a `host.ts` of the form of change 0145.
// This suite holds the examples of the first batch of M4.7, the kernel-function modules:
//
//   1. the manifest says `run`, names no `waitsFor`, and the `host.ts` is the form: one export,
//      `run`, a leading comment of one to three lines, the module imported by its own name and no
//      pipeline code;
//   2. both halves, `compile()` and the language service, read each module the same way, and the
//      module has no entry point (Rule 12.7);
//   3. each `run()` on the CPU tier gives what the plain-JavaScript reference computes
//      (`gallery/_reference.ts`), and `compare()` sees a wrong value;
//   4. each host file type-checks as an application's does: `tshc sync` writes the host views, and
//      `tsc` reads `gallery/tsconfig.json` with 0 errors.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { runCli, type CliHost } from '../src/cli/run.js';
import { bothTake } from '../src/testing/both-halves.js';
import { cpuSurface, driveOf, withCpuCanvas } from './_driver.js';
import { readManifest } from './_manifest.js';
import { compare, reference } from './gallery/_reference.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GALLERY = join(HERE, 'gallery');
const ids = [
  'kernel-push',
  'kernel-set-unique',
  'kernel-array-methods',
  'loop-kernel',
  'loop-reduction',
];
const read = (id: string, file: string): string => readFileSync(join(GALLERY, id, file), 'utf8');

describe('the manifest and the form of each host', () => {
  it.each(ids)('%s: example.json says run, and host.ts is the form', (id) => {
    const manifest = readManifest(join(GALLERY, id), id);
    expect(manifest.host).toBe('run');
    expect(manifest.waitsFor).toBeUndefined();
    const host = read(id, 'host.ts');
    expect(host).toContain(`from './${id}.shade.ts'`);
    expect(host).toMatch(/^export async function run\(/m);
    expect(host.match(/^export /gm)).toHaveLength(1);
    const lead = host.split('\n').findIndex((l) => !l.startsWith('//'));
    expect(lead).toBeGreaterThanOrEqual(1);
    expect(lead).toBeLessThanOrEqual(3);
    expect(host).not.toMatch(/createDevice|bindGroup|createBuffer|createRenderPipeline/);
  });

  it('has a reference for exactly the examples of the batch', () => {
    expect(Object.keys(reference()).sort()).toEqual([...ids].sort());
  });
});

describe('both halves read each module the same way (Rule 12.7)', () => {
  it.each(ids)('%s: no diagnostic, and no entry point', (id) => {
    const halves = bothTake(read(id, `${id}.shade.ts`), { fileName: `${id}.shade.ts` });
    const entries = halves.result.module.funcs.filter((f) => f.stage !== undefined);
    expect(entries.map((f) => String(f.stage))).toEqual([]);
  });
});

describe('the CPU tier: each run() gives the reference', () => {
  it.each(ids)('%s', async (id) => {
    const ran = await withCpuCanvas(async () => (await driveOf('gallery'))(cpuSurface, [id]));
    expect(compare(id, ran[id])).toEqual([]);
  });

  it('gives the values an author reads', async () => {
    const ran = await withCpuCanvas(async () => (await driveOf('gallery'))(cpuSurface, ids));
    const part = (id: string, name: string): readonly number[] =>
      (ran[id] as Record<string, readonly number[]>)[name]!;
    expect(part('kernel-push', 'indices').slice(0, 6)).toEqual([1, 4, 7, 8, 11, 14]);
    expect(part('kernel-push', 'indices')).toHaveLength(16);
    expect(part('kernel-set-unique', 'seen')).toEqual([5, 3, 1, 6, 4, 2]);
    expect(part('kernel-set-unique', 'found')).toEqual([
      15.75, 14.75, 15.5, 14.5, 15.25, 14.25, 15, -1, -1, -1,
    ]);
    expect(part('kernel-array-methods', 'first')).toEqual([7]);
    expect(part('loop-kernel', 'image')).toHaveLength(1024);
    expect(part('loop-reduction', 'total')).toEqual([5500]);
    expect(part('loop-reduction', 'bins')).toEqual(Array<number>(10).fill(100));
  });

  it('compare() sees a wrong value and a failed run (the instrument is not blind)', () => {
    const indices = reference()['kernel-push']!['indices']!.values.slice();
    expect(compare('kernel-push', { indices })).toEqual([]);
    expect(compare('kernel-push', { indices: indices.slice(1) })).toHaveLength(1);
    expect(compare('kernel-push', { indices: [...indices.slice(0, -1), 0] })).toHaveLength(1);
    expect(compare('kernel-push', 'TypeError: no tier')).toHaveLength(1);
    expect(compare('kernel-push', {})).toHaveLength(1);
  });
});

describe('each host file type-checks as an application does (surface §64)', () => {
  it('tshc sync writes the views, and tsc over gallery/tsconfig.json reports 0 errors', () => {
    const out: string[] = [];
    const host: CliHost = {
      cwd: HERE.replace(/\\/g, '/'),
      readFile: (p) => {
        try {
          return readFileSync(p, 'utf8');
        } catch {
          return undefined;
        }
      },
      writeFile: (p, text) => writeFileSync(p, text),
      kind: (p) => {
        const s = statSync(p, { throwIfNoEntry: false });
        return s === undefined ? undefined : s.isFile() ? 'file' : 'directory';
      },
      list: (p) => readdirSync(p),
      stdout: (t) => out.push(t),
      stderr: (t) => out.push(t),
    };
    expect(runCli(['sync', 'gallery'], host, { version: 'test' }), out.join('')).toBe(0);

    const config = ts.getParsedCommandLineOfConfigFile(join(GALLERY, 'tsconfig.json'), undefined, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
      },
    })!;
    expect(config.fileNames.filter((f) => f.endsWith('/host.ts')).length).toBe(ids.length);
    const errors = (program: ts.Program): string[] =>
      ts.getPreEmitDiagnostics(program).map((d) => {
        const at = d.file
          ? `${d.file.fileName.slice(HERE.length + 1)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1}): `
          : '';
        return `${at}TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
      });
    const program = ts.createProgram(config.fileNames, config.options);
    expect(errors(program)).toEqual([]);

    const wrong = join(GALLERY, 'kernel-push', 'wrong.ts').replace(/\\/g, '/');
    const base = ts.createCompilerHost(config.options);
    const text =
      "import { strong } from './kernel-push.shade.ts';\nexport const n = strong(new Float32Array(1), 0.5, 'out');\n";
    const virtual: ts.CompilerHost = {
      ...base,
      fileExists: (f) => f === wrong || base.fileExists(f),
      readFile: (f) => (f === wrong ? text : base.readFile(f)),
      getSourceFile: (f, v, ...rest) =>
        f === wrong ? ts.createSourceFile(f, text, v, true) : base.getSourceFile(f, v, ...rest),
    };
    const found = errors(
      ts.createProgram([...config.fileNames, wrong], config.options, virtual, program),
    );
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toMatch(/^gallery\/kernel-push\/wrong\.ts\(2\): TS2/);
  });
});
