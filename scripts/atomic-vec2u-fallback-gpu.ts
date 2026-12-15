// The differential of change 0194 for the WebGPU fallback: runs a program that stores to an
// `atomic<vec2u>` on the headless browser's real WebGPU device (the runtime of this repository,
// bundled), and holds every element to the lexicographic maximum and minimum that Node computes.
// A device that lacks `atomic-vec2u-min-max` (SwiftShader) runs the fallback form; one that has
// it runs the native form. The line "form:" says which. No adapter prints "not run".
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { compile } from '../src/compiler/ts/compile.js';
import { packModule } from '../src/compiler/ts/pack.js';
import { gateBrowserSettings } from './gate-browser.js';

const ELEMENTS = 64;
const INVOCATIONS = 4096;
export const SOURCE = `"use typeshade";
declare const most: storage<array<atomic<vec2u>>, "read_write">;
declare const least: storage<array<atomic<vec2u>>, "read_write">;
@compute([64])
export function main(g: builtin<"global_invocation_id">): void {
  const operand = vec2u(g.x * 7919, (g.x * 2654435761) >> 28);
  atomicStoreMax(most[g.x % ${ELEMENTS}], operand);
  atomicStoreMin(least[g.x % ${ELEMENTS}], operand);
}
`;

export function expected(): number[] {
  const most: [number, number][] = Array.from({ length: ELEMENTS }, () => [0, 0]);
  const least: [number, number][] = Array.from({ length: ELEMENTS }, () => [
    0xffffffff, 0xffffffff,
  ]);
  const above = (a: [number, number], b: [number, number]): boolean =>
    a[1] > b[1] || (a[1] === b[1] && a[0] > b[0]);
  for (let x = 0; x < INVOCATIONS; x++) {
    const low = Number((BigInt(x) * 7919n) & 0xffffffffn);
    const high = Number(((BigInt(x) * 2654435761n) & 0xffffffffn) >> 28n);
    const v: [number, number] = [low, high];
    const i = x % ELEMENTS;
    if (above(v, most[i]!)) most[i] = v;
    if (above(least[i]!, v)) least[i] = v;
  }
  return [...most, ...least].flat();
}

async function main(): Promise<void> {
  const built = await build({
    entryPoints: [fileURLToPath(new URL('./atomic-vec2u-fallback-page.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false,
  });
  const script = built.outputFiles[0]!.text;
  const pack = packModule(compile(SOURCE).module);
  const settings = gateBrowserSettings(process.env);
  const server = createServer((request, response) => {
    if (request.url === '/page.js') {
      response.setHeader('content-type', 'text/javascript');
      response.end(script);
    } else response.end('<html><script type="module" src="/page.js"></script></html>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
  const browser = await chromium.launch({
    ...(settings.launch.executablePath === undefined
      ? {}
      : { executablePath: settings.launch.executablePath }),
    args: [...settings.launch.args, '--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
    await page.goto(url);
    await page.waitForFunction(
      () => (globalThis as { runFallback?: unknown }).runFallback !== undefined,
    );
    const result = await page.evaluate(
      async ({ pack, invocations, elements }) => {
        const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
        if (gpu === undefined || (await gpu.requestAdapter()) === null)
          return { notRun: 'no adapter' };
        const run = (
          globalThis as unknown as { runFallback: (...a: unknown[]) => Promise<unknown> }
        ).runFallback;
        return { run: await run(pack, invocations, elements) };
      },
      { pack, invocations: INVOCATIONS, elements: ELEMENTS },
    );
    if ('notRun' in result) {
      console.log(`not run: ${String(result.notRun)}`);
      return;
    }
    const run = result.run as { tier: string; native: boolean; words: number[] };
    const want = expected();
    const bad = run.words.flatMap((w, i) => (w === want[i] ? [] : [i]));
    console.log(`form: ${run.native ? 'native' : 'fallback'} (tier ${run.tier})`);
    console.log(
      bad.length === 0
        ? `ok   ${want.length / 2} elements equal the lexicographic maximum and minimum`
        : `FAIL ${bad.length} words differ, the first at word ${bad[0]!}: got ${run.words[bad[0]!]!}, want ${want[bad[0]!]!}`,
    );
    if (bad.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].split('/').pop()!))
  await main();
