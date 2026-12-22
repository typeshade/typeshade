import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostFace } from '../src/compiler/ts/host-face.js';
import { createTypeshadeLanguageService } from '../src/language-service/index.js';
import {
  CONTEXTS,
  PATHS,
  SOURCE,
  WIDTH,
  wantedPixels,
  type HostCanvasReport,
  type HostCanvasRun,
} from './host-canvas-cases.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const GIVEN_BACK = ['VIEWPORT', 'DEPTH_RANGE', 'BLEND_COLOR', 'POLYGON_MODE'] as const;

interface Bundler {
  build(options: { entrypoints: string[]; target: 'browser'; format: 'esm' }): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { text(): Promise<string> }[];
  }>;
}

export async function hostCanvasBundle(): Promise<string> {
  const bun = (globalThis as { Bun?: Bundler }).Bun;
  if (bun === undefined) throw new Error('the host canvas page needs Bun: run the gate with bun');
  const fileName = '/host-canvas.shade.ts';
  const face = hostFace(SOURCE, { fileName, runtime: join(ROOT, 'src/runtime/host/runtime.ts') });
  const service = createTypeshadeLanguageService();
  service.openDocument(fileName, SOURCE);
  const said = [...face.diagnostics, ...service.getDiagnostics(fileName)];
  if (said.length > 0 || face.code === undefined)
    throw new Error(
      `the host canvas program is not clean: ${said.map((d) => d.message).join('; ')}`,
    );
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-host-canvas-'));
  try {
    writeFileSync(join(dir, 'shade.mjs'), face.code);
    writeFileSync(
      join(dir, 'main.ts'),
      [
        `import { runHostCanvas } from ${JSON.stringify(join(ROOT, 'scripts/host-canvas-page.ts'))};`,
        `import * as shade from './shade.mjs';`,
        `(globalThis as Record<string, unknown>)['__runHostCanvas'] = () => runHostCanvas(shade as never);`,
        '',
      ].join('\n'),
    );
    const built = await bun.build({
      entrypoints: [join(dir, 'main.ts')],
      target: 'browser',
      format: 'esm',
    });
    if (!built.success)
      throw new Error(`the host canvas page did not build: ${built.logs.map(String).join('\n')}`);
    return await built.outputs[0]!.text();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function runFaults(run: HostCanvasRun, reference: HostCanvasRun): string[] {
  const context = CONTEXTS.find((c) => c.name === run.context)!;
  const faults: string[] = [];
  if (run.failure !== undefined) faults.push(`it threw: ${run.failure}`);
  if (run.error !== 0) faults.push(`gl.getError() gives 0x${run.error.toString(16)}`);
  if (run.samples > 0 !== context.multisampled)
    faults.push(`the canvas has ${String(run.samples)} samples`);
  const want = wantedPixels(run.path, context.alpha);
  const at = want.findIndex((v, k) => v !== run.pixels[k]);
  if (at >= 0 || run.pixels.length !== want.length) {
    const p = Math.floor(at / 4);
    faults.push(
      `pixel (${String(p % WIDTH)}, ${String(Math.floor(p / WIDTH))}) is ${run.pixels.slice(p * 4, p * 4 + 4).join(' ')}, not ${want.slice(p * 4, p * 4 + 4).join(' ')}`,
    );
  }
  for (const name of GIVEN_BACK)
    if (run.after[name] !== run.before[name])
      faults.push(`${name} was ${run.before[name]!} and is ${run.after[name]!}`);
  for (const [name, value] of Object.entries(run.after))
    if (value !== reference.after[name])
      faults.push(`${name} is ${value}, and ${reference.after[name]!} with antialias off`);
  return faults;
}

export function hostCanvasVerdicts(report: HostCanvasReport): number {
  let failures = 0;
  for (const path of PATHS)
    for (const context of CONTEXTS) {
      const of = (name: string) => report.runs.find((r) => r.path === path && r.context === name);
      const run = of(context.name);
      const reference = of(context.alpha ? 'antialias off' : 'alpha and antialias off');
      const faults =
        run === undefined || reference === undefined ? ['not run'] : runFaults(run, reference);
      if (faults.length > 0) failures += 1;
      console.log(`${faults.length > 0 ? 'FAIL' : 'ok  '}  host canvas  ${path}, ${context.name}`);
      for (const f of faults) console.log(`        ${f}`);
    }
  const [first] = report.runs;
  const planted =
    first !== undefined &&
    runFaults({ ...first, pixels: first.pixels.map((v, k) => (k === 0 ? v ^ 1 : v)) }, first).some(
      (f) => f.startsWith('pixel ('),
    );
  if (!planted) {
    console.error('FAIL instrument: the host canvas comparison takes a wrong pixel');
    failures += 1;
  }
  console.log(
    `host canvas: ${String(PATHS.length * CONTEXTS.length)} draws into a context of the host · failures: ${String(failures)}`,
  );
  return failures;
}
