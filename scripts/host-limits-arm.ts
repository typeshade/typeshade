import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hostFace } from '../src/compiler/ts/host-face.js';
import { createTypeshadeLanguageService } from '../src/language-service/index.js';
import { SOURCE, WANTED, type HostLimitsReport } from './host-limits-cases.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

interface Bundler {
  build(options: { entrypoints: string[]; target: 'browser'; format: 'esm' }): Promise<{
    success: boolean;
    logs: unknown[];
    outputs: { text(): Promise<string> }[];
  }>;
}

export async function hostLimitsBundle(): Promise<string> {
  const bun = (globalThis as { Bun?: Bundler }).Bun;
  if (bun === undefined) throw new Error('the host limits page needs Bun: run the gate with bun');
  const fileName = '/host-limits.shade.ts';
  const face = hostFace(SOURCE, { fileName, runtime: join(ROOT, 'src/runtime/host/runtime.ts') });
  const service = createTypeshadeLanguageService();
  service.openDocument(fileName, SOURCE);
  const said = [...face.diagnostics, ...service.getDiagnostics(fileName)];
  if (said.length > 0 || face.code === undefined)
    throw new Error(
      `the host limits program is not clean: ${said.map((d) => d.message).join('; ')}`,
    );
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-host-limits-'));
  try {
    writeFileSync(join(dir, 'shade.mjs'), face.code);
    writeFileSync(
      join(dir, 'main.ts'),
      [
        `import { runHostLimits } from ${JSON.stringify(join(ROOT, 'scripts/host-limits-page.ts'))};`,
        `import * as shade from './shade.mjs';`,
        `(globalThis as Record<string, unknown>)['__runHostLimits'] = () => runHostLimits(shade as never);`,
        '',
      ].join('\n'),
    );
    const built = await bun.build({
      entrypoints: [join(dir, 'main.ts')],
      target: 'browser',
      format: 'esm',
    });
    if (!built.success)
      throw new Error(`the host limits page did not build: ${built.logs.map(String).join('\n')}`);
    return await built.outputs[0]!.text();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function hostLimitsVerdicts({ results }: HostLimitsReport): number {
  let failures = 0;
  for (const [name, want] of Object.entries(WANTED)) {
    const got = results[name] ?? 'not run';
    if (got !== want) failures += 1;
    console.log(`${got === want ? 'ok  ' : 'FAIL'}  host limits  ${name}`);
    if (got !== want) console.log(`        got ${got}\n        not ${want}`);
  }
  console.log(
    `host limits: ${String(Object.keys(WANTED).length)} lost contexts and sizes at a limit · failures: ${String(failures)}`,
  );
  return failures;
}
