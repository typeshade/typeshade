// ═══ The learning path (change 0145) ═══
//
// Each step is a `"use typeshade"` module and the host file that runs it, `examples/path/<id>/`.
// The module is part of the `.shade.ts` corpus, so `shade-examples.test.ts`, the emit goldens and
// the compile gate hold it. This suite holds the rest:
//
//   1. `pathExamples` (`typeshade/examples`) is the directories, in `_order.ts`'s order, with the
//      text of each file as it is on disk: `path/index.ts` is `_registry.ts`'s output;
//   2. each module is read by both halves, `compile()` and the language service, on the same
//      source (Rule 12.7);
//   3. each host's `run()`, imported through the Vite plugin in Vitest's pipeline, gives on the
//      CPU tier what the plain-JavaScript reference computes (`path/_reference.ts`), and the host
//      is the form of change 0145: `run`, and `animate` only where the step moves;
//   4. each host file type-checks as an application's does: `tshc sync` writes the host views, and
//      `tsc` reads `path/tsconfig.json` with 0 errors.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Program } from 'typescript/sync';
import { parseSourceFile } from '../src/compiler/ts/program/source-file.js';
import { runCli, type CliHost } from '../src/cli/run.js';
import { compile, compileModule } from '../src/index.js';
import { bothTake } from '../src/testing/both-halves.js';
import { pathExamples } from './index.js';
import { PATH_ORDER } from './path/_order.js';
import { REGISTRY, renderPathRegistry } from './path/_registry.js';
import { cpuSurface, driveOf, withCpuCanvas } from './_driver.js';
import { compare, reference, INPUTS } from './path/_reference.js';
import { painting } from './path/image-blur/painting.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PATH = join(HERE, 'path');
const ids = [...PATH_ORDER];
const COMPUTE = ['double-array', 'sum-array', 'parallel-sum', 'histogram'];
const KERNEL_FUNCTIONS = ['double-array', 'image-blur', 'sum-array'];
const COMPUTE_SHADERS = COMPUTE.filter((id) => !KERNEL_FUNCTIONS.includes(id));
const drawing = ids.filter((id) => !COMPUTE_SHADERS.includes(id) && !KERNEL_FUNCTIONS.includes(id));

describe('pathExamples: the directories, in order, with their text', () => {
  it('lists every step directory, in the order of _order.ts', () => {
    const dirs = readdirSync(PATH, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(dirs.length).toBeGreaterThanOrEqual(4);
    expect(pathExamples.map((s) => s.id)).toEqual(ids);
    expect([...ids].sort()).toEqual(dirs);
    expect(pathExamples.map((s) => s.step)).toEqual(
      [...pathExamples.map((s) => s.step)].sort((a, b) => a - b),
    );
  });

  it('carries the text of both files as they are on disk', () => {
    for (const s of pathExamples) {
      expect(s.shadeSource, s.id).toBe(readFileSync(join(HERE, s.shadeFile), 'utf8'));
      expect(s.hostSource, s.id).toBe(readFileSync(join(HERE, s.hostFile), 'utf8'));
      expect(s.shadeSource.startsWith('"use typeshade";'), s.id).toBe(true);
      expect(s.hostSource, s.id).toContain(`from './${s.id}.shade.ts'`);
      expect(s.blurb.length, s.id).toBeGreaterThan(40);
    }
  });

  it('is the file _registry.ts writes (run `bun examples/path/_registry.ts` after an edit)', async () => {
    expect(readFileSync(REGISTRY, 'utf8')).toBe(await renderPathRegistry());
  });
});

describe('the host form: run, and animate only where the step moves', () => {
  it.each(pathExamples.map((s) => [s.id, s.hostSource] as const))('%s', (id, host) => {
    const compute = COMPUTE.includes(id);
    expect(host, id).toMatch(
      compute
        ? /^export async function run\([a-z]+ = \d+(, [a-z]+ = \d+)?\): Promise<(Float32Array|Uint32Array|number)>/m
        : /^export async function run\(canvas: HTMLCanvasElement \| OffscreenCanvas/m,
    );
    const moves = id === 'moving-wave' || id === 'bouncing-balls';
    expect(/^export function animate\(canvas: HTMLCanvasElement\)/m.test(host), id).toBe(moves);
    expect(host.match(/^export /gm)?.length, id).toBe(moves ? 2 : 1);
    const lead = host.split('\n').findIndex((l) => !l.startsWith('//'));
    expect(lead, id).toBeGreaterThanOrEqual(1);
    expect(lead, id).toBeLessThanOrEqual(3);
    expect(host, id).not.toMatch(/createDevice|bindGroup|createBuffer|createRenderPipeline/);
  });

  it('step 1 passes no bindings (Rule 8.24) and step 3 is the first uniform with fields', () => {
    const source = (id: string): string => pathExamples.find((s) => s.id === id)!.shadeSource;
    const host = (id: string): string => pathExamples.find((s) => s.id === id)!.hostSource;
    expect(host('first-color')).toContain('await fs(canvas);');
    expect(source('uv-gradient')).toContain('declare const size: uniform<vec2>;');
    expect(source('uv-gradient')).not.toContain('interface');
    expect(source('moving-wave')).toMatch(/interface Frame \{\s*size: vec2;\s*time: f32;\s*\}/);
    expect(host('uv-gradient')).toContain('{ size: [canvas.width, canvas.height] }');
  });
});

describe('both halves read each module the same way (Rule 12.7)', () => {
  const stages = (id: string): string[] =>
    bothTake(pathExamples.find((s) => s.id === id)!.shadeSource, {
      fileName: `${id}.shade.ts`,
    }).result.module.funcs.map((f) => String(f.stage));

  it.each(drawing)(
    '%s: no diagnostic from compile() or the language service, one fragment entry',
    (id) => {
      expect(stages(id).filter((s) => s === 'fragment')).toHaveLength(1);
      expect(stages(id).filter((s) => s === 'vertex' || s === 'compute')).toEqual([]);
    },
  );

  it.each(COMPUTE_SHADERS)(
    '%s: no diagnostic from compile() or the language service, one compute entry',
    (id) => {
      expect(stages(id).filter((s) => s === 'compute')).toHaveLength(1);
      expect(stages(id).filter((s) => s === 'vertex' || s === 'fragment')).toEqual([]);
    },
  );

  it('sum-array: both halves take the kernel function, and the oracle sum is the JavaScript sum', () => {
    const step = pathExamples.find((s) => s.id === 'sum-array')!;
    const halves = bothTake(step.shadeSource, { fileName: 'sum-array.shade.ts' });
    expect(halves.result.module.funcs.map((f) => String(f.stage))).not.toContain('compute');
    expect(halves.hover('function sum')).toContain('sum(xs: array<f32>): f32');
    const oracle = compileModule(
      compile(step.shadeSource, { fileName: 'sum-array.shade.ts' }).module,
      {
        precision: 'f64',
      },
    );
    const numbers = Array.from({ length: INPUTS.sum.count }, (_, i) => (i % 10) + 1);
    const sum = oracle.fns['sum'] as unknown as (xs: number[]) => number;
    expect(sum(numbers)).toBe(numbers.reduce((a, b) => a + b, 0));
    expect(sum(numbers)).toBe(5500);
  });

  it('double-array: both halves take the kernel function, and the oracle doubles each number', () => {
    const step = pathExamples.find((s) => s.id === 'double-array')!;
    const halves = bothTake(step.shadeSource, { fileName: 'double-array.shade.ts' });
    expect(halves.result.module.funcs.map((f) => String(f.stage))).not.toContain('compute');
    expect(halves.hover('function doubled')).toContain('doubled(numbers: array<f32>)');
    const oracle = compileModule(halves.result.module, { precision: 'f64' });
    const numbers = Array.from({ length: INPUTS.double.count }, (_, i) => i);
    (oracle.fns['doubled'] as unknown as (xs: number[]) => void)(numbers);
    expect(numbers).toEqual(reference()['double-array']);
  });

  it('image-blur: both halves take the kernel function, and the oracle blur is the 3 by 3 average', () => {
    const step = pathExamples.find((s) => s.id === 'image-blur')!;
    const halves = bothTake(step.shadeSource, { fileName: 'image-blur.shade.ts' });
    expect(halves.result.module.funcs.map((f) => String(f.stage))).not.toContain('compute');
    expect(halves.hover('function blur')).toContain('blur(width: u32, height: u32');
    const oracle = compileModule(halves.result.module, { precision: 'f64' });
    const { width, height, grey } = painting;
    const source = Array.from(grey, (value) => value / 255);
    const blurred = new Array<number>(width * height).fill(0);
    (oracle.fns['blur'] as unknown as (...a: unknown[]) => void)(width, height, source, blurred);
    const right = blurred.slice(0, width).map((v) => Math.round(v * 255));
    const row = reference()['image-blur']!.slice(4 * width, 8 * width);
    expect(right).toEqual(Array.from({ length: width }, (_, x) => row[4 * x]));
  });

  it('the editor types the position builtin and the uniform as the compiler does', () => {
    const halves = bothTake(pathExamples.find((s) => s.id === 'uv-gradient')!.shadeSource, {
      fileName: 'uv-gradient.shade.ts',
    });
    expect(halves.hover('size: uniform')).toContain('vec2');
    expect(halves.hover('uv =')).toContain('vec2');
    expect(halves.result.module.bindings.map((b) => b.name)).toEqual(['size']);
  });
});

describe('the CPU tier: each step draws the reference where example.json lists cpu', () => {
  for (const { id, tiers } of pathExamples) {
    const listed = tiers.includes('cpu');
    it(`${id}: run() on the CPU tier ${listed ? 'gives' : 'does not give'} the reference, as example.json says`, async () => {
      const ran = await withCpuCanvas(async () => (await driveOf('path'))(cpuSurface, [id]));
      if (listed) expect(compare(id, ran[id])).toEqual([]);
      else expect(compare(id, ran[id]).length, JSON.stringify(ran[id])).toBeGreaterThan(0);
    });
  }

  it('compare() sees a wrong pixel and a failed run (the instrument is not blind)', () => {
    const want = [...reference()['first-color']!];
    expect(compare('first-color', { pixels: want })).toEqual([]);
    want[0] = want[0]! + 10;
    expect(compare('first-color', { pixels: want })).toHaveLength(1);
    expect(compare('first-color', 'TypeError: no tier')).toHaveLength(1);
    expect(new Set(reference()['first-color']!.filter((_, i) => i % 4 === 0))).toEqual(
      new Set([51]),
    );
  });

  it('the steps draw different pictures', () => {
    const pictures = Object.entries(reference())
      .filter(([id]) => id !== 'sum-array')
      .map(([, p]) => p.join(','));
    expect(new Set(pictures).size).toBe(pictures.length);
  });
});

describe('each host file type-checks as an application does (surface §64)', () => {
  it('tshc sync writes the views, and tsc over path/tsconfig.json reports 0 errors', () => {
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
    expect(runCli(['sync', 'path'], host, { version: 'test' }), out.join('')).toBe(0);

    const config = ts.getParsedCommandLineOfConfigFile(join(PATH, 'tsconfig.json'), undefined, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (d) => {
        throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
      },
    })!;
    expect(config.fileNames.filter((f) => f.endsWith('/host.ts')).length).toBe(ids.length);
    const errors = (program: Program): string[] =>
      ts.getPreEmitDiagnostics(program).map((d) => {
        const at = d.file
          ? `${d.file.fileName.slice(HERE.length + 1)}(${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1}): `
          : '';
        return `${at}TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
      });
    const program = ts.createProgram(config.fileNames, config.options);
    expect(errors(program)).toEqual([]);

    const wrong = join(PATH, 'uv-gradient', 'wrong.ts').replace(/\\/g, '/');
    const base = ts.createCompilerHost(config.options);
    const text =
      "import { fs } from './uv-gradient.shade.ts';\nexport const f = fs({} as OffscreenCanvas, { size: [1] });\n";
    const virtual: ts.CompilerHost = {
      ...base,
      fileExists: (f) => f === wrong || base.fileExists(f),
      readFile: (f) => (f === wrong ? text : base.readFile(f)),
      getSourceFile: (f, v, ...rest) =>
        f === wrong ? parseSourceFile(f, text) : base.getSourceFile(f, v, ...rest),
    };
    const found = errors(
      ts.createProgram([...config.fileNames, wrong], config.options, virtual, program),
    );
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toMatch(/^path\/uv-gradient\/wrong\.ts\(2\): TS2/);
  });
});
