import type { Page } from 'playwright';
import { gateBrowserSettings } from '../gate-browser.js';
import { withBlankPage } from './browser.js';
import { parseSpirvDump, type SpirvModule } from './spirv.js';
import { pipelineInPage } from './tint-page.js';
import type { Job } from './types.js';

export type Compiled = { readonly modules: readonly SpirvModule[] } | { readonly error: string };

const DONE = 'driver-cost: pipeline done';

async function compileOne(page: Page, job: Job): Promise<Compiled> {
  const dumps: string[] = [];
  let seen: () => void;
  const done = new Promise<void>((resolve) => (seen = resolve));
  const listen = (message: { text(): string }): void => {
    const text = message.text();
    if (text === DONE) seen();
    else if (text.includes('Dumped SPIRV')) dumps.push(text);
  };
  page.on('console', listen);
  try {
    const error = await page.evaluate(pipelineInPage, { job, done: DONE });
    await done;
    if (error !== null) return { error: `Tint: ${error}` };
    return { modules: dumps.map((d) => parseSpirvDump(d)!) };
  } catch (e) {
    return { error: `Tint: ${String(e).slice(0, 300)}` };
  } finally {
    page.off('console', listen);
  }
}

export async function tintSpirv(jobs: ReadonlyMap<string, Job>): Promise<Map<string, Compiled>> {
  const settings = gateBrowserSettings(process.env);
  const args = [
    ...settings.launch.args,
    '--enable-dawn-features=dump_shaders,allow_unsafe_apis',
    '--disable-gpu-shader-disk-cache',
  ];
  return withBlankPage({ executablePath: settings.launch.executablePath, args }, async (page) => {
    const compiled = new Map<string, Compiled>();
    for (const [key, job] of jobs) compiled.set(key, await compileOne(page, job));
    return compiled;
  });
}
