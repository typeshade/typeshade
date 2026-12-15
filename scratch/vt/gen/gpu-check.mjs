// Runs the generator on the CPU oracle and on WebGPU (SwiftShader) for the same texels; prints the largest difference.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { compile, compileModuleJs } from '../../../src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');
const r = compile(readFileSync(new URL('./sandgen.shade.ts', import.meta.url), 'utf8'));
const cpu = compileModuleJs(r.module);
const patches = [[0, 0, 1024, 1024], [3000, 3000, 1024, 1024], [2048, 512, 1024, 1024]];
const server = createServer((_, res) => res.end('<html></html>')).listen(8124);
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage();
await page.goto('http://localhost:8124/');
const gpu = await page.evaluate(async ({ wgsl, patches }) => {
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter.requestDevice();
  const module = device.createShaderModule({ code: wgsl });
  const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const outs = [];
  for (const p of patches) {
    const n = p[2] * p[3];
    const uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(uniform, 0, new Uint32Array(p));
    const out = device.createBuffer({ size: n * 12, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = device.createBuffer({ size: n * 12, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }, { binding: 1, resource: { buffer: out } }] });
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(n / 256));
    pass.end();
    enc.copyBufferToBuffer(out, 0, read, 0, n * 12);
    device.queue.submit([enc.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const f = new Float32Array(read.getMappedRange().slice(0));
    let bin = '';
    const bytes = new Uint8Array(f.buffer);
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    outs.push(btoa(bin));
  }
  return outs;
}, { wgsl: r.wgsl, patches });
let worst = 0;
let worstBits = 0;
let differing = 0;
let flips = 0;
let total = 0;
const rows = [];
patches.forEach((p, k) => {
  const g = new Float32Array(Buffer.from(gpu[k], 'base64').buffer.slice(0));
  let max = 0;
  let count = 0;
  for (let i = 0; i < p[2] * p[3]; i++) {
    const c = cpu.fns['sand'](p[0] + (i % p[2]), p[1] + Math.floor(i / p[2]));
    for (let ch = 0; ch < 3; ch++) {
      const d = Math.abs(Math.fround(c[ch]) - g[i * 3 + ch]);
      if (d > max) max = d;
      if (d > 0) count++;
      if (Math.round(255 * Math.fround(c[ch])) !== Math.round(255 * g[i * 3 + ch])) flips++;
      total++;
    }
  }
  differing += count;
  worst = Math.max(worst, max);
  rows.push({ patch: p, maxAbsDiff: max, maxIn255Units: max * 255, differingValues: count });
});
console.log('differences are between Math.fround(oracle) and the GPU f32 value');
console.log(JSON.stringify({ rows, worst, worstIn255Units: worst * 255, differingFraction: differing / total, eightBitFlips: flips, eightBitFlipFraction: flips / total, values: total }, null, 1));
await browser.close();
server.close();
