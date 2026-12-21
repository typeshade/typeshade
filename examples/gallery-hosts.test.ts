// ═══ The gallery hosts (change 0145, M4.7) ═══
//
// A gallery example whose manifest says `"host": "run"` has a `host.ts` of the form of change 0145.
// This suite holds the examples of the first four batches of M4.7: the kernel-function modules, and
// the modules whose host calls a `@compute` entry with its bindings by name and a workgroup count,
// `loop-on-cpu`, whose kernel functions run on the CPU tier, and four modules that reach
// `workgroupBarrier()`, which the CPU tier refuses:
//
//   1. the manifest says `run`, names no `waitsFor`, and the `host.ts` is the form: one export,
//      `run`, a leading comment of one to three lines, the module imported by its own name and no
//      pipeline code;
//   2. both halves, `compile()` and the language service, read each module the same way, and a
//      module of the first batch has no entry point while one of the second has a `@compute` entry
//      (Rule 12.7);
//   3. each `run()` whose `example.json` lists `cpu` gives on the CPU tier what the plain-JavaScript
//      reference computes (`gallery/_reference.ts`), and `compare()` sees a wrong value; a host
//      that leaves `cpu` out is refused there with the Rule 8.24 message, and its reference holds
//      on the phased oracle;
//   4. each host file type-checks as an application's does: `tshc sync` writes the host views, and
//      `tsc` reads `gallery/tsconfig.json` with 0 errors.

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Program } from 'typescript/sync';
import { parseSourceFile } from '../src/compiler/ts/program/source-file.js';
import { runCli, type CliHost } from '../src/cli/run.js';
import { bothHalves, bothTake } from '../src/testing/both-halves.js';
import { cpuSurface, driveOf, withCpuCanvas } from './_driver.js';
import { readManifest } from './_manifest.js';
import { hostFace } from '../src/compiler/ts/host-face.js';
import type { ComputeEntry } from '../src/core/host-entry.js';
import { specializeEntry } from '../src/core/host-overrides.js';
import { compare, INPUTS, reference } from './gallery/_reference.js';
import { dispatchCompute } from '../src/core/debug/dispatch.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const GALLERY = join(HERE, 'gallery');
const ids = [
  'kernel-push',
  'kernel-set-unique',
  'kernel-array-methods',
  'loop-kernel',
  'loop-reduction',
  'array-length',
  'atomic-histogram',
  'compute-reduction-twin',
  'gpu-console',
  'loop-on-cpu',
  'loop-struct-array',
  'particle-step',
  'workgroup-scratch',
  'compute-sync',
  'workgroup-override',
  'workgroup-reduce',
  'workgroup-tile-2d',
];
const entryIds = [
  'array-length',
  'atomic-histogram',
  'compute-reduction-twin',
  'gpu-console',
  'particle-step',
  'workgroup-scratch',
  'compute-sync',
  'workgroup-override',
  'workgroup-reduce',
  'workgroup-tile-2d',
];
const read = (id: string, file: string): string => readFileSync(join(GALLERY, id, file), 'utf8');
const listsCpu = (id: string): boolean =>
  (readManifest(join(GALLERY, id), id).tiers ?? ['webgpu', 'webgl2', 'cpu']).includes('cpu');
const cpuIds = ids.filter(listsCpu);
const gpuOnlyIds = ids.filter((id) => !listsCpu(id));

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
  it.each(ids.filter((id) => id !== 'loop-on-cpu'))(
    '%s: no diagnostic, and the entry points it should have',
    (id) => {
      const halves = bothTake(read(id, `${id}.shade.ts`), { fileName: `${id}.shade.ts` });
      const entries = halves.result.module.funcs.filter((f) => f.stage !== undefined);
      expect(entries.map((f) => String(f.stage))).toEqual(entryIds.includes(id) ? ['compute'] : []);
    },
  );
});

describe('loop-on-cpu: both halves give the six TS8070 warnings and nothing else', () => {
  it('compile() and the editor report the same six warnings, with no error and no entry point', () => {
    const halves = bothHalves(read('loop-on-cpu', 'loop-on-cpu.shade.ts'), {
      fileName: 'loop-on-cpu.shade.ts',
    });
    const warnings = halves.result.diagnostics.map((d) => `typeshade ${d.code}: ${d.message}`);
    expect(halves.compiler).toEqual([]);
    expect(warnings).toHaveLength(6);
    expect(warnings.every((w) => w.startsWith('typeshade TS8070: '))).toBe(true);
    expect(halves.editor.map((e) => e.replace(/^typeshade (\d+):/, 'typeshade TS$1:'))).toEqual(
      warnings,
    );
    expect(halves.result.module.funcs.filter((f) => f.stage !== undefined)).toEqual([]);
  });
});

describe('the CPU tier: each run() gives the reference', () => {
  it.each(cpuIds)('%s', async (id) => {
    const ran = await withCpuCanvas(async () => (await driveOf('gallery'))(cpuSurface, [id]));
    expect(compare(id, ran[id])).toEqual([]);
  });

  it('gives the values an author reads', async () => {
    const ran = await withCpuCanvas(async () => (await driveOf('gallery'))(cpuSurface, cpuIds));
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
    expect(part('array-length', 'dst').slice(0, 4)).toEqual([2, 4, 6, 8]);
    expect(part('atomic-histogram', 'bins')).toEqual([30, 20, 30, 20, 30, 20, 30, 20]);
    expect(part('atomic-histogram', 'maxBin')).toEqual([7]);
    expect(part('compute-reduction-twin', 'output').slice(0, 3)).toEqual([36, 61, 60]);
    expect(part('loop-on-cpu', 'halved')).toEqual([0, 0, 0, -2, 0, 4, 2, -3]);
    expect(part('loop-on-cpu', 'first')).toEqual([3]);
    expect(part('loop-on-cpu', 'nearest')).toEqual([4]);
    expect(part('loop-on-cpu', 'prefix')).toEqual([0, 5, 8, 6, 12, 16, 18, 15]);
    expect(part('gpu-console', 'out')).toEqual([2, 4, 6, 8, 10, 12, 14, 16]);
    expect(part('loop-struct-array', 'pos')).toHaveLength(32);
    expect(part('loop-struct-array', 'vel')[1]).toBeCloseTo(2.58, 5);
    expect(part('particle-step', 'age')).toEqual(Array<number>(20).fill(1));
    expect(part('particle-step', 'vel').slice(12, 14)).toEqual([0, 0]);
    expect(part('workgroup-scratch', 'dst').slice(0, 9)).toEqual([16, 9, 4, 1, 0, 1, 4, 9, 16]);
    expect(part('workgroup-scratch', 'counts')).toEqual(Array<number>(100).fill(2));
  });

  it('compare() sees a wrong value and a failed run (the instrument is not blind)', () => {
    const indices = reference()['kernel-push']!['indices']!.values.slice();
    expect(compare('kernel-push', { indices })).toEqual([]);
    expect(compare('kernel-push', { indices: indices.slice(1) })).toHaveLength(1);
    expect(compare('kernel-push', { indices: [...indices.slice(0, -1), 0] })).toHaveLength(1);
    expect(compare('kernel-push', 'TypeError: no tier')).toHaveLength(1);
    expect(compare('kernel-push', {})).toHaveLength(1);
  });

  it('compare() takes any input value for firstValue of atomic-histogram', () => {
    const ok = {
      bins: [30, 20, 30, 20, 30, 20, 30, 20],
      count: [200],
      maxBin: [7],
    };
    expect(compare('atomic-histogram', { ...ok, firstValue: [0] })).toEqual([]);
    expect(compare('atomic-histogram', { ...ok, firstValue: [350] })).toEqual([]);
    expect(compare('atomic-histogram', { ...ok, firstValue: [351] })).toHaveLength(1);
    expect(compare('atomic-histogram', { ...ok, count: [199], firstValue: [0] })).toHaveLength(1);
  });
});

describe('a host that reaches workgroupBarrier(): the CPU tier refuses it, the GPU tiers hold it', () => {
  const barrierIds = [
    'compute-sync',
    'workgroup-override',
    'workgroup-reduce',
    'workgroup-tile-2d',
  ];

  it('lists no CPU tier for exactly these four, and names Rule 8.24 and workgroupBarrier() in the note', () => {
    expect(gpuOnlyIds).toEqual(barrierIds);
    for (const id of barrierIds) {
      const manifest = readManifest(join(GALLERY, id), id);
      expect(manifest.tiers).toContain('webgpu');
      expect(manifest.tierNotes?.cpu).toContain('Rule 8.24');
      expect(manifest.tierNotes?.cpu).toContain('workgroupBarrier()');
    }
  });

  it.each(barrierIds)(
    '%s: the call is refused on the CPU tier with the Rule 8.24 message',
    async (id) => {
      const ran = await withCpuCanvas(async () => (await driveOf('gallery'))(cpuSurface, [id]));
      const refusal = ran[id];
      expect(typeof refusal).toBe('string');
      expect(refusal).toMatch(/has no tier: .*cpu: it reaches workgroupBarrier\(\)/);
      expect(refusal).toContain('not supported yet on the CPU tier (Rule 8.24)');
      expect(compare(id, refusal)).toHaveLength(1);
    },
  );

  const entryOf = (id: string): ComputeEntry => {
    const path = join(GALLERY, id, `${id}.shade.ts`);
    const face = hostFace(read(id, `${id}.shade.ts`), { fileName: path });
    const exported = face.exports!.find((e) => e.kind === 'compute') as unknown as {
      entry: ComputeEntry;
    };
    return exported.entry;
  };

  it('lists the WebGL2 tier exactly when the compiler gives the entry a WebGL2 program the host can use', () => {
    for (const id of barrierIds) expect(entryOf(id).gl, id).toBeDefined();
    const listed = (id: string): boolean =>
      (readManifest(join(GALLERY, id), id).tiers ?? []).includes('webgl2');
    expect(barrierIds.filter(listed)).toEqual([
      'compute-sync',
      'workgroup-reduce',
      'workgroup-tile-2d',
    ]);
  });

  it('workgroup-override: the shape its host selects is one the WebGL2 tier refuses', () => {
    const host = read('workgroup-override', 'host.ts');
    expect(host).toContain('count > 512 ? 256 : 64');
    expect(host).toContain('constants: { WG_SIZE: size }');
    const entry = entryOf('workgroup-override');
    expect(entry.wg).toEqual([64, 1, 1]);
    const longer = specializeEntry(entry, { constants: { WG_SIZE: 256 } });
    expect(longer.gl).toBeUndefined();
    expect(longer.noGl).toContain('not supported yet on the WebGL2 tier');
    expect(longer.noGl).toContain('[256, 1, 1]');
    expect(specializeEntry(entry, { constants: { WG_SIZE: 64 } }).gl).toBeDefined();
  });
});

describe('the reference of a barrier module holds on the phased oracle, which runs the barrier', () => {
  const moduleOf = (id: string) =>
    bothTake(read(id, `${id}.shade.ts`), { fileName: `${id}.shade.ts` }).result.module;
  const numbers = (n: number, f: (i: number) => number): number[] =>
    Array.from({ length: n }, (_, i) => f(i));
  const got = (values: unknown): number[] => [...(values as number[])];

  it('compute-sync: the oracle names a winner, and compare() holds the output to it', () => {
    const { count } = INPUTS.sync;
    const bindings = { claimed: 0, out: numbers(count, (i) => i * 3) };
    dispatchCompute(moduleOf('compute-sync'), 'cs', 1, bindings);
    const ran = { claimed: [bindings.claimed], out: got(bindings.out) };
    expect(compare('compute-sync', ran)).toEqual([]);
    expect(compare('compute-sync', { ...ran, claimed: [0] })).toHaveLength(1);
    expect(compare('compute-sync', { ...ran, claimed: [count + 1] })).toHaveLength(1);
    expect(compare('compute-sync', { ...ran, out: ran.out.map((x) => x + 1) })).toHaveLength(1);
    const other = { claimed: [6], out: numbers(count, (i) => i * 3 + 5 + (i === 5 ? 0 : 6)) };
    expect(compare('compute-sync', other)).toEqual([]);
  });

  it('workgroup-override: both selected sizes copy the input', () => {
    const { count } = INPUTS.override;
    const src = numbers(count, (i) => (i % 17) - 8);
    for (const size of [64, 256]) {
      const dst = numbers(count, () => 0);
      dispatchCompute(
        moduleOf('workgroup-override'),
        'copy',
        Math.ceil(count / size),
        { src, dst },
        { overrides: { WG_SIZE: size } },
      );
      expect(compare('workgroup-override', { dst })).toEqual([]);
    }
  });

  it('workgroup-reduce: one sum for each workgroup', () => {
    const { groups } = INPUTS.sums;
    const src = numbers(groups * 64, (i) => (i % 7) - 3);
    const sums = numbers(groups, () => 0);
    dispatchCompute(moduleOf('workgroup-reduce'), 'reduce', groups, { src, sums });
    expect(compare('workgroup-reduce', { sums })).toEqual([]);
    expect(
      compare('workgroup-reduce', { sums: sums.map((x, i) => (i === 3 ? x + 1 : x)) }),
    ).toHaveLength(1);
  });

  it('workgroup-tile-2d: a blur inside each tile, clamped at the image edge', () => {
    const { width, height } = INPUTS.tile;
    const src = numbers(width * height, (i) => (i * 3) % 11);
    const dst = numbers(width * height, () => 0);
    const bindings = { size: [width, height], src, dst };
    dispatchCompute(
      moduleOf('workgroup-tile-2d'),
      'blur',
      [Math.ceil(width / 8), Math.ceil(height / 8), 1],
      bindings,
    );
    expect(compare('workgroup-tile-2d', { dst })).toEqual([]);
    expect(
      compare('workgroup-tile-2d', { dst: dst.map((x, i) => (i === 9 ? x + 1 : x)) }),
    ).toHaveLength(1);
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
    const errors = (program: Program): string[] =>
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
        f === wrong ? parseSourceFile(f, text) : base.getSourceFile(f, v, ...rest),
    };
    const found = errors(
      ts.createProgram([...config.fileNames, wrong], config.options, virtual, program),
    );
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toMatch(/^gallery\/kernel-push\/wrong\.ts\(2\): TS2/);
  });
});
