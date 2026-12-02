import { chromium } from 'playwright';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { emitGlslModule, emitModule } from '../src/index.js';
import { compileTsSource } from '../src/compiler/ts/source-file.js';
import { gateBrowserSettings } from '../scripts/gate-browser.js';

const entry = (expr: string, helpers = ''): string => `"use typeshade"
${helpers}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(${expr} + uv.y, 0., 0., 1.);
}
`;

const FORMS: readonly (readonly [string, string, string?])[] = [
  ['A2 h', 'h(0.)', 'function h(a: f32): f32 { return sqrt(sin(a) - 2.); }'],
  ['A2 g', 'g(4.)', 'function g(a: f32): f32 { return acos(sqrt(a)); }'],
  ['A2 w', 'w(1.)', 'function w(a: f32): f32 { return sin(a) * 2.; }'],
  ['A2 v', 'v(0.)', 'function v(a: f32): f32 { return sqrt(cos(a)); }'],
  ['residual binop overflow', 'ov(1.)', 'function ov(a: f32): f32 { return (cos(a) + 3.) * 3e38 * 10.; }'],
  ['residual div0', 'dz(1.)', 'function dz(a: f32): f32 { return 1. / (sin(0.) * a); }'],
  ['residual direct', 'sqrt(sin(0.) - 2.)'],
  ['residual vec', 'sqrt(vec2(sin(0.) - 2., 1.)).y', 'function vv(a: f32): f32 { return sqrt(vec2(sin(a) - 2., 1.)).y; }'],
  ['residual vec helper', 'vv(0.)', 'function vv(a: f32): f32 { return sqrt(vec2(sin(a) - 2., 1.)).y; }'],
  ['residual module const', 'kk(0.)', 'const K: f32 = sin(0.) - 2.;\nfunction kk(a: f32): f32 { return sqrt(K) + a; }'],
];

const settings = gateBrowserSettings(process.env);
const browser = await chromium.launch(settings.launch);
const page = await browser.newPage();
const server = createServer((_, res) => {
  res.setHeader('content-type', 'text/html');
  res.end('<!doctype html><title>0156</title>');
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);

const onTint = async (wgsl: string): Promise<string> =>
  page.evaluate(async (code) => {
    const adapter = await (navigator as any).gpu.requestAdapter();
    const device = await adapter.requestDevice();
    const module = device.createShaderModule({ code });
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter((m: any) => m.type === 'error');
    device.destroy();
    return errors.length === 0 ? 'accepts' : `refuses: ${errors[0].message}`;
  }, wgsl);

const onAngle = async (vs: string | undefined, fsText: string | undefined): Promise<string> =>
  page.evaluate(
    ([v, f]) => {
      const gl = document.createElement('canvas').getContext('webgl2')!;
      const one = (type: number, src: string | undefined): string => {
        if (src === undefined) return 'none';
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return gl.getShaderParameter(s, gl.COMPILE_STATUS)
          ? `accepts${gl.getShaderInfoLog(s) ? ` (${gl.getShaderInfoLog(s)!.trim()})` : ''}`
          : `refuses: ${gl.getShaderInfoLog(s)}`;
      };
      return one(gl.FRAGMENT_SHADER, f);
    },
    [vs, fsText] as const,
  );

for (const [group, expr, helpers] of FORMS) {
  const r: any = compileTsSource(entry(expr, helpers));
  const errors = r.diagnostics.filter((d: any) => d.category === 'error');
  if (errors.length > 0) {
    console.log(`${group} | ${expr} | compile(): ${errors[0].code} ${errors[0].message}`);
    continue;
  }
  const wgsl: string = emitModule(r);
  const glslFs: string = emitGlslModule(r, 'fragment');
  const line = wgsl.split('\n').filter((l) => l.trim() !== '' && !/^(struct|\s*@location|\s*@builtin)/.test(l));
  console.log(
    `${group} | ${expr} | Tint ${await onTint(wgsl)} | ANGLE ${await onAngle(undefined, glslFs)}\n    ${line.map((l) => l.trim()).join(' ; ')}`,
  );
}
await browser.close();
server.close();
