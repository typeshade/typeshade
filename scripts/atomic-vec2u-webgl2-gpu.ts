// The differential of change 0194, milestone c, for the WebGL2 pass program: runs programs that
// store to an `atomic<vec2u>` through the program runtime of this repository (bundled) on the
// WebGL2 context of the headless browser, and holds every element to the lexicographic maximum
// and minimum that Node computes, from an element that holds a prior value. One program has
// each request in a loop, which the pass program runs as one pass for each iteration. No WebGL2
// context prints "not run".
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
const PRIOR_MOST = [123, 3] as const;
const PRIOR_LEAST = [456, 9] as const;

export const source = (loop: boolean): string => `"use typeshade";
declare const most: storage<array<atomic<vec2u>>, "read_write">;
declare const least: storage<array<atomic<vec2u>>, "read_write">;
@compute([64])
export function main(g: builtin<"global_invocation_id">): void {
${
  loop
    ? `  for (let i = 0; i < 3; i++) {
    const operand = vec2u(g.x * 7919 + u32(i) * 31, ((g.x * 2654435761) >> 28) + u32(i));
    atomicStoreMax(most[g.x % ${ELEMENTS}], operand);
    atomicStoreMin(least[g.x % ${ELEMENTS}], operand);
  }`
    : `  const operand = vec2u(g.x * 7919, (g.x * 2654435761) >> 28);
  atomicStoreMax(most[g.x % ${ELEMENTS}], operand);
  atomicStoreMin(least[g.x % ${ELEMENTS}], operand);`
}
}
`;

type Pair = [number, number];
const key = (p: Pair): bigint => (BigInt(p[1]) << 32n) | BigInt(p[0]);

export function expected(loop: boolean): number[] {
  const most: Pair[] = Array.from({ length: ELEMENTS }, () => [...PRIOR_MOST]);
  const least: Pair[] = Array.from({ length: ELEMENTS }, () => [...PRIOR_LEAST]);
  for (let x = 0; x < INVOCATIONS; x++)
    for (let i = 0; i < (loop ? 3 : 1); i++) {
      const low = Number((BigInt(x) * 7919n + BigInt(loop ? i * 31 : 0)) & 0xffffffffn);
      const high = Number(((BigInt(x) * 2654435761n) & 0xffffffffn) >> 28n) + (loop ? i : 0);
      const v: Pair = [low, high];
      const e = x % ELEMENTS;
      if (key(v) > key(most[e]!)) most[e] = v;
      if (key(v) < key(least[e]!)) least[e] = v;
    }
  return [...most, ...least].flat();
}

async function main(): Promise<void> {
  const built = await build({
    entryPoints: [fileURLToPath(new URL('./atomic-vec2u-webgl2-page.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false,
  });
  const script = built.outputFiles[0]!.text;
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
      () => (globalThis as { runWebGl2?: unknown }).runWebGl2 !== undefined,
    );
    const context = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (gl === null) return null;
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(info === null ? gl.RENDERER : info.UNMASKED_RENDERER_WEBGL));
    });
    if (context === null) {
      console.log('not run: no WebGL2 context');
      return;
    }
    console.log(`renderer: ${context}`);
    for (const loop of [false, true]) {
      const pack = packModule(compile(source(loop)).module);
      const made = pack.gl?.computes?.['main'];
      if (made === undefined || 'none' in made)
        throw new Error(`no pass program: ${made === undefined ? 'absent' : made.none}`);
      const run = (await page.evaluate(
        async ({ pack, invocations, elements, most, least }) => {
          const f = (globalThis as unknown as { runWebGl2: (...a: unknown[]) => Promise<unknown> })
            .runWebGl2;
          return f(pack, invocations, elements, most, least);
        },
        {
          pack,
          invocations: INVOCATIONS,
          elements: ELEMENTS,
          most: Array.from({ length: ELEMENTS }, () => [...PRIOR_MOST]).flat(),
          least: Array.from({ length: ELEMENTS }, () => [...PRIOR_LEAST]).flat(),
        },
      )) as { tier: string; words: number[] };
      const want = expected(loop);
      const bad = run.words.flatMap((w, i) => (w === want[i] ? [] : [i]));
      const name = loop ? 'each request in a loop of 3' : 'one request';
      console.log(
        bad.length === 0
          ? `ok   ${name} (tier ${run.tier}): ${want.length / 2} elements equal the lexicographic maximum and minimum, from a prior value`
          : `FAIL ${name} (tier ${run.tier}): ${bad.length} words differ, the first at word ${bad[0]!}: got ${run.words[bad[0]!]!}, want ${want[bad[0]!]!}`,
      );
      if (bad.length > 0) process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].split('/').pop()!))
  await main();
