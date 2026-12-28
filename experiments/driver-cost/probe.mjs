import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? 'driver-cost-out';
const programs = JSON.parse(readFileSync(join(out, 'programs.json'), 'utf8'));
const REPEATS = 5;
const isReplica = (p) => p.name.startsWith('replica');
const server = createServer((_, r) => r.end('<html></html>'));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
const CACHES_OFF = ['--disable-gpu-shader-disk-cache', '--disable-gpu-program-cache'];
const FULLSCREEN = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

const withPage = async (args, run) => {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', ...args] });
  try {
    const page = await browser.newPage();
    const logs = [];
    page.on('console', (m) => logs.push(m.text()));
    await page.goto(url);
    return await run(page, logs, browser.version());
  } finally {
    await browser.close();
  }
};

const linkOnce = (page, job) =>
  page.evaluate(({ vertex, fragment }) => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl === null) return { error: 'no webgl2' };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const debug = gl.getExtension('WEBGL_debug_shaders');
    const shader = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      return s;
    };
    const t0 = performance.now();
    const v = shader(gl.VERTEX_SHADER, vertex);
    const f = shader(gl.FRAGMENT_SHADER, fragment);
    const compiled = gl.getShaderParameter(f, gl.COMPILE_STATUS);
    const t1 = performance.now();
    const program = gl.createProgram();
    gl.attachShader(program, v);
    gl.attachShader(program, f);
    gl.linkProgram(program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
    const t2 = performance.now();
    const result = {
      renderer: gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      translateMs: t1 - t0,
      linkMs: t2 - t1,
      error: linked
        ? null
        : `${gl.getShaderInfoLog(f)} ${gl.getProgramInfoLog(program)} ${compiled}`,
      hlsl: debug?.getTranslatedShaderSource(f) ?? '',
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return result;
  }, job);

const jobOf = (p) => ({ vertex: p.vertex ?? FULLSCREEN, fragment: p.fragment });
const rows = Object.fromEntries(
  programs.map((p) => [p.name, { characters: p.fragment.length, linkMs: [] }]),
);

const D3D11 = [
  '--use-angle=d3d11',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-swiftshader',
  ...CACHES_OFF,
];
let angle = {};
for (let repeat = 0; repeat < REPEATS; repeat++) {
  const order = programs.filter((p) => repeat === 0 || isReplica(p));
  if (repeat % 2) order.reverse();
  await withPage(D3D11, async (page, _logs, version) => {
    await linkOnce(page, {
      vertex: FULLSCREEN,
      fragment: programs.find((p) => p.name === 'replica-empty').fragment,
    });
    for (const p of order) {
      const r = await linkOnce(page, jobOf(p)).catch((e) => ({ error: String(e) }));
      angle = { version, renderer: r.renderer ?? angle.renderer };
      const row = rows[p.name];
      row.linkMs.push(r.linkMs);
      row.linkError = r.error;
      row.hlslText = r.hlsl;
    }
  });
}
console.log('ANGLE', JSON.stringify(angle));

const kits = 'C:/Program Files (x86)/Windows Kits/10/bin';
const tool = (exe) =>
  (existsSync(kits) ? readdirSync(kits) : [])
    .filter((d) => /^10\./.test(d))
    .sort()
    .reverse()
    .map((d) => join(kits, d, 'x64', exe))
    .find(existsSync);
const fxc = tool('fxc.exe');
const dxc = tool('dxc.exe');
console.log('fxc', fxc, 'dxc', dxc);

const count = (text, pattern) => (text.match(pattern) ?? []).length;
const readDxbc = (asm) => ({
  instructions: Number(/Approximately (\d+) instruction/.exec(asm)?.[1] ?? NaN),
  temps: Number(/dcl_temps (\d+)/.exec(asm)?.[1] ?? 0),
  loops: count(asm, /^\s*loop\s*$/gm),
  samples: count(asm, /^\s*(sample|ld|gather4)\w*[ (]/gm),
});
mkdirSync(join(out, 'hlsl'), { recursive: true });
for (const [name, row] of Object.entries(rows)) {
  const file = join(out, 'hlsl', `${name}.hlsl`);
  writeFileSync(file, row.hlslText ?? '');
  delete row.hlslText;
  if (!fxc) continue;
  for (const level of isReplica({ name }) ? ['/O0', '/O1', '/O2', '/O3'] : ['/O2']) {
    const asm = join(out, 'hlsl', `${name}${level.replace('/', '.')}.asm`);
    const t = performance.now();
    const r = spawnSync(fxc, ['/nologo', '/T', 'ps_5_0', '/E', 'main', level, '/Fc', asm, file], {
      encoding: 'utf8',
    });
    const ms = performance.now() - t;
    row[level] =
      r.status === 0
        ? { ms, ...readDxbc(readFileSync(asm, 'utf8')) }
        : { ms, error: (r.stderr || String(r.error)).slice(0, 400) };
    row[level].warnings = [...new Set((r.stderr + r.stdout).match(/warning X\d+/g) ?? [])];
  }
}

const dawn = async (label, extra) => {
  try {
    await withPage(
      ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', ...CACHES_OFF, ...extra],
      async (page, logs) => {
        for (const p of programs.filter(isReplica)) {
          logs.length = 0;
          const r = await page.evaluate(async (wgsl) => {
            const adapter = await navigator.gpu?.requestAdapter();
            if (!adapter) return { error: 'no adapter' };
            const device = await adapter.requestDevice();
            const module = device.createShaderModule({ code: wgsl });
            const v = device.createShaderModule({
              code: '@vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i), 0, 0, 1); }',
            });
            const t = performance.now();
            let error = null;
            try {
              await device.createRenderPipelineAsync({
                layout: 'auto',
                vertex: { module: v },
                fragment: { module, targets: [{ format: 'rgba8unorm' }] },
              });
            } catch (e) {
              error = String(e);
            }
            const ms = performance.now() - t;
            await new Promise((r) => setTimeout(r, 300));
            const { vendor, architecture, description } = adapter.info;
            return { ms, error, vendor, architecture, description };
          }, p.wgsl);
          const dir = join(out, label);
          mkdirSync(dir, { recursive: true });
          logs.forEach((l, i) => writeFileSync(join(dir, `${p.name}.${i}.txt`), l));
          console.log(
            label,
            p.name,
            JSON.stringify(r),
            logs.map((l) => l.slice(0, 40).replace(/\s+/g, ' ')).join(' | '),
          );
        }
      },
    );
  } catch (e) {
    console.log(label, 'FAILED', String(e).slice(0, 500));
  }
};
const DUMP = 'dump_shaders,allow_unsafe_apis';
await dawn('dawn-default', [`--enable-dawn-features=${DUMP}`]);
await dawn('dawn-dxc', [`--enable-dawn-features=${DUMP},use_dxc`]);
await dawn('dawn-fxc', [`--enable-dawn-features=${DUMP}`, '--disable-dawn-features=use_dxc']);
await dawn('dawn-swiftshader', [
  `--enable-dawn-features=${DUMP}`,
  '--use-webgpu-adapter=swiftshader',
]);

writeFileSync(join(out, 'results.json'), JSON.stringify({ angle, fxc, dxc, rows }, null, 1));
for (const [name, row] of Object.entries(rows)) console.log('ROW', name, JSON.stringify(row));
server.close();
