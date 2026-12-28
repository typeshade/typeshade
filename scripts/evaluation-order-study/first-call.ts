import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { compile } from '../../src/compiler/ts/compile.js';
import { hostFace } from '../../src/compiler/ts/host-face.js';
import { packModule } from '../../src/index.js';
import { bunBuild } from '../bun-build/client.js';
import { gateBrowserSettings } from '../gate-browser.js';

const KERNEL = `"use typeshade";
export function bumpInPlace(rows: array<f32>, dx: f32) {
  for (let i: u32 = 0; i < rows.length; i++) { rows[i] = rows[i] + dx; }
}
`;
const DRAWN = `"use typeshade";
declare const rows: storage<array<f32>>;
@vertex export function vs(i: builtin<"vertex_index">): builtin<"position", vec4> {
  return vec4(f32(i % 2) * 4. - 1., f32(i / 2) * 4. - 1., 0., 1.);
}
@fragment export function fs(): location<0, vec4> { return vec4(rows[0], 0., 0., 1.); }
`;

export async function firstCallRounds(waits: boolean): Promise<number[]> {
  const root = resolve(import.meta.dirname, '../..');
  const dir = mkdtempSync(join(tmpdir(), 'typeshade-first-call-'));
  const face = hostFace(KERNEL, {
    fileName: '/k.shade.ts',
    runtime: join(root, 'src/runtime/host/runtime.ts'),
  });
  const drawn = compile(DRAWN);
  const error = [...face.diagnostics, ...drawn.diagnostics].find((d) => d.category === 'error');
  if (error !== undefined) throw new Error(error.message);
  writeFileSync(join(dir, 'k.js'), face.code!);
  writeFileSync(
    join(dir, 'entry.ts'),
    `import { bumpInPlace } from './k.js';
import { createDevice } from ${JSON.stringify(join(root, 'src/runtime/device.ts'))};
export const manifest = ${JSON.stringify(packModule(drawn.module))};
export { bumpInPlace, createDevice };`,
  );
  const built = await bunBuild({
    entrypoints: [join(dir, 'entry.ts')],
    target: 'browser',
    format: 'esm',
  });
  rmSync(dir, { recursive: true, force: true });
  if (!built.success) throw new Error(built.logs.join('\n'));
  const server = createServer((request, response) => {
    const script = request.url === '/m.js';
    response.setHeader('content-type', script ? 'text/javascript' : 'text/html');
    response.end(script ? built.outputs[0]!.text : '<html></html>');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const settings = gateBrowserSettings(process.env);
  const browser = await chromium.launch({
    ...(settings.launch.executablePath === undefined
      ? {}
      : { executablePath: settings.launch.executablePath }),
    args: [...settings.launch.args, '--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}/`);
    return await page.evaluate(async (waits) => {
      const url = '/m.js';
      const m = (await import(url)) as Record<string, any>;
      const device = await m['createDevice']({ prefer: ['webgpu'] });
      const native = device.native;
      const rows = device.array(new Float32Array([0, 0, 0, 0]));
      const target = native.createTexture({ size: [1, 1], format: 'rgba32float', usage: 17 });
      const pipe = await device
        .load(m['manifest'])
        .render({ targets: [{ format: 'rgba32float' }] });
      const seen: number[] = [];
      for (let round = 0; round < 4; round++) {
        const call = m['bumpInPlace'](rows, 1);
        if (waits) {
          await call;
          await device.wait();
        }
        const frame = device.frame();
        frame.pass({ color: [{ target, clear: [0, 0, 0, 0] }] }, (p: any) =>
          p.draw(pipe, { rows }, { count: 3 }),
        );
        const submitted = frame.submit();
        const buffer = native.createBuffer({ size: 256, usage: 9 });
        const encoder = native.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture: target }, { buffer, bytesPerRow: 256 }, [1, 1]);
        native.queue.submit([encoder.finish()]);
        await buffer.mapAsync(1);
        seen.push(new Float32Array(buffer.getMappedRange())[0]!);
        await submitted;
      }
      seen.push(-1, (await rows.read())[0]);
      return seen;
    }, waits);
  } finally {
    await browser.close();
    server.close();
  }
}

if (import.meta.main) {
  for (const waits of [false, true])
    console.log(
      `#1268 ${waits ? 'awaited' : 'not awaited'}: ${JSON.stringify(await firstCallRounds(waits))}, JavaScript [1,2,3,4]`,
    );
  process.exit(0);
}
