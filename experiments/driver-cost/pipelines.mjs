import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const [dir, outFile, ...args] = process.argv.slice(2);
const only = process.env.ONLY?.split(',');
const modules = readdirSync(dir)
  .filter((f) => f.endsWith('.wgsl') && (!only || only.includes(basename(f, '.wgsl'))))
  .map((f) => ({ name: basename(f, '.wgsl'), code: readFileSync(join(dir, f), 'utf8') }));
const server = createServer((_, r) => r.end('<html></html>'));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chromium' }),
  args: [
    '--no-sandbox',
    '--enable-unsafe-webgpu',
    '--ignore-gpu-blocklist',
    '--disable-gpu-shader-disk-cache',
    '--enable-dawn-features=allow_unsafe_apis',
    ...args,
  ],
});
const page = await browser.newPage();
const dumps = [];
page.on('console', (m) => m.text().includes('Dumped SPIRV') && dumps.push(m.text()));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const rows = [];
for (const m of modules) {
  const r = await page
    .evaluate(async ({ code }) => {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) return { fatal: 'no adapter' };
      const device = await adapter.requestDevice({
        requiredFeatures: [...adapter.features],
        requiredLimits: Object.fromEntries(
          [
            'maxStorageBuffersPerShaderStage',
            'maxStorageTexturesPerShaderStage',
            'maxSampledTexturesPerShaderStage',
            'maxBindingsPerBindGroup',
            'maxInterStageShaderVariables',
            'maxComputeWorkgroupStorageSize',
            'maxComputeInvocationsPerWorkgroup',
            'maxColorAttachmentBytesPerSample',
          ]
            .filter((k) => k in adapter.limits)
            .map((k) => [k, adapter.limits[k]]),
        ),
      });
      const module = device.createShaderModule({ code });
      const errors = (await module.getCompilationInfo()).messages
        .filter((x) => x.type === 'error')
        .map((x) => x.message);
      const found = [...code.matchAll(/@(compute|vertex|fragment)[^{;]*?\bfn\s+(\w+)/g)].map(
        (x) => ({ stage: x[1], entry: x[2] }),
      );
      const { vendor, architecture, description } = adapter.info;
      const rows = [];
      if (!errors.length)
        for (const e of found.filter((x) => x.stage === 'compute')) {
          const t = performance.now();
          let error = null;
          try {
            await device.createComputePipelineAsync({
              layout: 'auto',
              compute: { module, entryPoint: e.entry },
            });
          } catch (x) {
            error = String(x).slice(0, 300);
          }
          rows.push({ ...e, ms: performance.now() - t, error });
        }
      return {
        adapter: { vendor, architecture, description },
        errors,
        rows,
        others: found.filter((x) => x.stage !== 'compute').length,
      };
    }, m)
    .catch((e) => ({ fatal: String(e).slice(0, 300) }));
  console.log(
    m.name,
    JSON.stringify(r.fatal ?? r.adapter),
    (r.errors ?? []).slice(0, 2).join(' / '),
  );
  for (const x of r.rows ?? []) {
    rows.push({ module: m.name, ...x });
    console.log('  ', x.entry, x.ms.toFixed(1), x.error ?? '');
  }
}
if (dumps.length) writeFileSync(outFile + '.spirv.json', JSON.stringify(dumps));
writeFileSync(outFile, JSON.stringify(rows, null, 1));
await browser.close();
server.close();
