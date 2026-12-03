// proto 1941: one program, read on compile() (both halves), Tint, ANGLE/WebGL2 and the CPU engines.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { gateBrowserSettings } from '../gate-browser.js';
import { compile } from '../../src/compiler/ts/compile.js';
import { bothHalves } from '../../src/testing/both-halves.js';
import { compileModule } from '../../src/core/oracle.js';
import { compileModuleJs } from '../../src/core/cpu-codegen.js';

const H = '"use typeshade";\n';
interface Case {
  id: string;
  op: 'pack' | 'index-read' | 'index-write';
  form: 'const' | 'runtime';
  label: string;
  src: string;
  u: number[];
  k: number[];
  oracleFn: string;
  oracleArgs: unknown[];
  outLen: number;
}
const cases: Case[] = [];
const vals: [string, string, number][] = [
  ['1.0 (control)', '1.', 1], ['65504', '65504.', 65504], ['65520', '65520.', 65520], ['1e5', '100000.', 1e5],
  ['3e38', '3e38', 3e38], ['-1e5', '-100000.', -1e5], ['1e-9 (below smallest subnormal)', '0.000000001', 1e-9],
  ['+Infinity', '1. / 0.', Infinity], ['-Infinity', '-1. / 0.', -Infinity], ['NaN', '0. / 0.', NaN],
];
for (const [label, expr, v] of vals) {
  cases.push({ id: `pack-const ${label}`, op: 'pack', form: 'const', label, u: [0, 0, 0, 0], k: [0, 0, 0, 0], outLen: 1,
    src: `${H}@fragment export function fs(): vec4u { return vec4u(pack2x16float(vec2(${expr}, 1.)), 0, 0, 0); }\n`,
    oracleFn: 'fs', oracleArgs: [] });
  cases.push({ id: `pack-run ${label}`, op: 'pack', form: 'runtime', label, u: [v, 0, 0, 0], k: [0, 0, 0, 0], outLen: 1,
    src: `${H}declare const u: uniform<vec4>;\nfunction h(x: f32): u32 { return pack2x16float(vec2(x, 1.)); }\n@fragment export function fs(): vec4u { return vec4u(h(u.x), 0, 0, 0); }\n`,
    oracleFn: 'h', oracleArgs: [v] });
}
const comps = ['x', 'y', 'z', 'w'];
const U = [10, 20, 30, 40];
for (const n of [2, 3, 4]) {
  const ctor = `vec${n}(${comps.slice(0, n).map((c) => `u.${c}`).join(', ')})`;
  const params = comps.slice(0, n).map((c) => `${c}: f32`).join(', ');
  const args = comps.slice(0, n).map((c) => `u.${c}`).join(', ');
  const ctorP = `vec${n}(${comps.slice(0, n).join(', ')})`;
  const idxs: [string, number][] = [['n-1 (control)', n - 1], ['n', n], ['n+1', n + 1], ['1000000', 1000000], ['-1', -1]];
  for (const [il, i] of idxs) {
    const L = `vec${n} i=${il}(${i})`;
    cases.push({ id: `read-const ${L}`, op: 'index-read', form: 'const', label: L, u: U, k: [0, 0, 0, 0], outLen: 1,
      src: `${H}declare const u: uniform<vec4>;\n@fragment export function fs(): vec4u { let v = ${ctor}; return vec4u(bitcast<u32>(v[${i}]), 0, 0, 0); }\n`,
      oracleFn: 'fs', oracleArgs: [] });
    cases.push({ id: `read-run ${L}`, op: 'index-read', form: 'runtime', label: L, u: U, k: [i, 0, 0, 0], outLen: 1,
      src: `${H}declare const u: uniform<vec4>;\ndeclare const k: uniform<vec4i>;\nfunction rd(${params}, i: i32): f32 { let v = ${ctorP}; return v[i]; }\n@fragment export function fs(): vec4u { return vec4u(bitcast<u32>(rd(${args}, k.x)), 0, 0, 0); }\n`,
      oracleFn: 'rd', oracleArgs: [...U.slice(0, n), i] });
    const r = (c: string, j: number) => (j < n ? `bitcast<u32>(r.${c})` : '0');
    const mk = (lit: boolean) => `${H}declare const u: uniform<vec4>;\n${lit ? '' : 'declare const k: uniform<vec4i>;\n'}function wr(${params}, i: i32): vec${n} { let v = ${ctorP}; v[${lit ? i : 'i'}] = 99.; return v; }\n@fragment export function fs(): vec4u { let r = wr(${args}, ${lit ? 0 : 'k.x'}); return vec4u(${[0, 1, 2, 3].map((j) => r(comps[j]!, j)).join(', ')}); }\n`;
    cases.push({ id: `write-const ${L}`, op: 'index-write', form: 'const', label: L, u: U, k: [0, 0, 0, 0], outLen: 4, src: mk(true), oracleFn: 'wr', oracleArgs: [...U.slice(0, n), 0] });
    cases.push({ id: `write-run ${L}`, op: 'index-write', form: 'runtime', label: L, u: U, k: [i, 0, 0, 0], outLen: 4, src: mk(false), oracleFn: 'wr', oracleArgs: [...U.slice(0, n), i] });
  }
}
const only = process.env.ONLY;
const run = only ? cases.filter((c) => c.id.includes(only)) : cases;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
const bitsOf = (x: number): number => { f32[0] = x; return u32[0]!; };
const f16 = (b: number): number => { const s = b & 0x8000 ? -1 : 1, e = (b >> 10) & 31, m = b & 1023; return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15); };
const fromBits = (b: number): number => { u32[0] = b; return f32[0]!; };

interface Prep { c: Case; compileDiag: string[]; editorDiag: string[]; wgsl: string; glsl: string; oracle: Record<string, string>; text: string }
const prep: Prep[] = run.map((c) => {
  const h = bothHalves(c.src);
  const res = h.result;
  const oracle: Record<string, string> = {};
  const ok = res.wgsl !== undefined;
  for (const [name, mk] of [['interp-f64', () => compileModule(res.module, { gpuStubs: true })], ['interp-f32', () => compileModule(res.module, { gpuStubs: true, precision: 'f32' })], ['codegen-f64', () => compileModuleJs(res.module, { gpuStubs: true })], ['codegen-f32', () => compileModuleJs(res.module, { gpuStubs: true, precision: 'f32' })]] as const) {
    if (!ok) { oracle[name] = 'no module'; continue; }
    try {
      const out = mk().fns[c.oracleFn]!(...(c.oracleArgs as never[])) as unknown;
      const rec = (x: unknown): string => Array.isArray(x) || ArrayBuffer.isView(x) ? '[' + Array.from(x as ArrayLike<unknown>).map(rec).join(',') + ']' : typeof x === 'number' ? (c.op === 'pack' ? '0x' + (x >>> 0).toString(16) : String(x)) : String(x);
      oracle[name] = rec(out);
    } catch (e) { oracle[name] = 'throws: ' + String((e as Error).message).slice(0, 80); }
  }
  return { c, compileDiag: h.compiler, editorDiag: h.editor, wgsl: res.wgsl ?? '', glsl: res.glsl?.fragment ?? '', oracle, text: h.compiler.join(' | ') };
});

const settings = gateBrowserSettings(process.env);
const browser = await chromium.launch(settings.launch);
const page = await browser.newPage();
await page.route('https://gate.test/', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
await page.goto('https://gate.test/');
const dev = await page.evaluate(async (items) => {
  const out: any[] = [];
  const nav = navigator as any;
  const adapter = await nav.gpu?.requestAdapter();
  const device = adapter ? await adapter.requestDevice() : undefined;
  const info = adapter?.info ? { vendor: adapter.info.vendor, architecture: adapter.info.architecture, device: adapter.info.device, description: adapter.info.description, isFallback: adapter.isFallbackAdapter } : null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
  let glInfo: any = null;
  if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); glInfo = { renderer: gl.getParameter(gl.RENDERER), version: gl.getParameter(gl.VERSION), unmaskedRenderer: e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null, unmaskedVendor: e ? gl.getParameter(e.UNMASKED_VENDOR_WEBGL) : null }; }
  const vsw = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { var p = array<vec2<f32>,3>(vec2<f32>(-1.,-1.), vec2<f32>(3.,-1.), vec2<f32>(-1.,3.)); return vec4<f32>(p[i], 0., 1.); }`;
  for (const it of items) {
    const rec: any = { id: it.id };
    if (device && it.wgsl) {
      try {
        device.pushErrorScope('validation');
        const fm = device.createShaderModule({ code: it.wgsl });
        const ci = await fm.getCompilationInfo();
        const errs = ci.messages.filter((m: any) => m.type === 'error');
        rec.tint = errs.length ? 'REFUSED: ' + errs.map((m: any) => m.message).join(' | ').slice(0, 220) : 'accepts';
        if (!errs.length) {
          const binds = [...it.wgsl.matchAll(/@group\(0\) @binding\((\d+)\) var<uniform> (\w+)/g)].map((m: any) => ({ b: +m[1], n: m[2] }));
          const bgl = device.createBindGroupLayout({ entries: binds.map((x: any) => ({ binding: x.b, visibility: 2, buffer: { type: 'uniform' } })) });
          const pipe = device.createRenderPipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }), vertex: { module: device.createShaderModule({ code: vsw }), entryPoint: 'vs' }, fragment: { module: fm, entryPoint: 'fs', targets: [{ format: 'rgba32uint' }] } });
          const tex = device.createTexture({ size: [1, 1], format: 'rgba32uint', usage: 0x10 | 0x01 });
          const bufs = binds.map((x: any) => { const buf = device.createBuffer({ size: 16, usage: 0x40 | 0x08 }); const data = x.n === 'u' ? new Float32Array(it.u) : new Int32Array(it.k); device.queue.writeBuffer(buf, 0, data); return { binding: x.b, resource: { buffer: buf } }; });
          const bg = device.createBindGroup({ layout: bgl, entries: bufs });
          const rb = device.createBuffer({ size: 256, usage: 0x01 | 0x08 });
          const enc = device.createCommandEncoder();
          const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
          pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
          enc.copyTextureToBuffer({ texture: tex }, { buffer: rb, bytesPerRow: 256 }, [1, 1]);
          device.queue.submit([enc.finish()]);
          await rb.mapAsync(1);
          rec.webgpu = Array.from(new Uint32Array(rb.getMappedRange().slice(0, 16)));
          rb.unmap();
        }
        const err = await device.popErrorScope();
        if (err) rec.webgpuError = err.message.slice(0, 200);
      } catch (e: any) { rec.webgpuError = String(e.message).slice(0, 200); }
    }
    if (gl && it.glsl) {
      try {
        const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
        const vs = sh(gl.VERTEX_SHADER, `#version 300 es\nvoid main(){ vec2 p[3]=vec2[3](vec2(-1.,-1.),vec2(3.,-1.),vec2(-1.,3.)); gl_Position=vec4(p[gl_VertexID],0.,1.); }`);
        const fs = sh(gl.FRAGMENT_SHADER, it.glsl);
        if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) rec.angle = 'REFUSED: ' + (gl.getShaderInfoLog(fs) ?? '').slice(0, 220);
        else {
          const prog = gl.createProgram()!; gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) rec.angle = 'LINK ERROR: ' + (gl.getProgramInfoLog(prog) ?? '').slice(0, 200);
          else {
            rec.angle = 'accepts';
            gl.useProgram(prog);
            const blocks = [...it.glsl.matchAll(/layout\(std140\) uniform (\w+) \{/g)].map((m: any) => m[1] as string);
            blocks.forEach((bn, idx) => {
              const buf = gl.createBuffer()!; gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
              gl.bufferData(gl.UNIFORM_BUFFER, bn.startsWith('u_') ? new Float32Array(it.u) : new Int32Array(it.k), gl.STATIC_DRAW);
              gl.bindBufferBase(gl.UNIFORM_BUFFER, idx, buf);
              gl.uniformBlockBinding(prog, gl.getUniformBlockIndex(prog, bn), idx);
            });
            const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, 1, 1);
            const fb = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            gl.viewport(0, 0, 1, 1);
            gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array([0, 0, 0, 0]));
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            const px = new Uint32Array(4);
            gl.readPixels(0, 0, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, px);
            rec.webgl2 = Array.from(px);
            const ge = gl.getError(); if (ge) rec.glError = ge;
          }
        }
      } catch (e: any) { rec.glError = String(e.message).slice(0, 200); }
    }
    out.push(rec);
  }
  return { out, info, glInfo, ua: navigator.userAgent };
}, prep.map((p) => ({ id: p.c.id, wgsl: p.wgsl, glsl: p.glsl, u: p.c.u, k: p.c.k })));
console.log('browser', await browser.version());
await browser.close();

const fmt = (op: Case['op'], bits: number[] | undefined, len: number): string => {
  if (!bits) return 'none';
  const b = bits.slice(0, len);
  if (op === 'pack') return `0x${b[0]!.toString(16).padStart(8, '0')} (x=${f16(b[0]! & 0xffff)})`;
  return '[' + b.map((x) => String(fromBits(x))).join(',') + ']';
};
const rows = prep.map((p, i) => {
  const d = dev.out[i];
  const wgpu = fmt(p.c.op, d.webgpu, p.c.outLen);
  const gl2 = fmt(p.c.op, d.webgl2, p.c.outLen);
  const oracleVals = Object.entries(p.oracle).map(([k, v]) => `${k}=${v}`);
  const oraclePresent = Object.values(p.oracle).filter((v) => !v.startsWith('throws') && v !== 'no module' && v !== 'undefined');
  const a = d.webgpu && d.webgl2 ? (JSON.stringify(d.webgpu.slice(0, p.c.outLen)) === JSON.stringify(d.webgl2.slice(0, p.c.outLen)) ? 'WebGPU=WebGL2' : 'WebGPU!=WebGL2') : 'n/a';
  return { id: p.c.id, op: p.c.op, form: p.c.form, label: p.c.label, compileDiag: p.compileDiag, editorDiag: p.editorDiag, tint: d.tint ?? 'not run (no WGSL)', angle: d.angle ?? 'not run (no GLSL)', wgpu, gl2, wgpuRaw: d.webgpu, gl2Raw: d.webgl2, oracle: p.oracle, oracleVals, oraclePresent: oraclePresent.length, agreeDevices: a, errs: [d.webgpuError, d.glError].filter(Boolean), wgsl: p.wgsl, glsl: p.glsl };
});
writeFileSync(process.env.OUT ?? '/tmp/measure/raw/1941-results.json', JSON.stringify({ browser: await Promise.resolve(dev.ua), info: dev.info, glInfo: dev.glInfo, rows }, null, 1));
console.log(JSON.stringify({ info: dev.info, glInfo: dev.glInfo, ua: dev.ua }));
for (const r of rows) console.log(r.id, '|', r.compileDiag.join(';').slice(0, 90), '|', r.editorDiag.join(';').slice(0, 60), '|', r.tint.slice(0, 60), '|', r.wgpu, '|', r.gl2, '|', r.oracleVals.join(' '), r.errs.join(''));
