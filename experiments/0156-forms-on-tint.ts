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

const HELPERS = `function root(a: f32): f32 { return sqrt(a); }
function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
function mul(a: f32, b: f32): f32 { return a * b; }
function div(a: f32, b: f32): f32 { return a / b; }
function pw(a: f32, b: f32): f32 { return a ** b; }
function ex(a: f32): f32 { return exp(a); }
function lg(a: f32): f32 { return log2(a); }
`;

const FORMS: readonly (readonly [string, string, string?])[] = [
  ['#1876', 'length(vec2(3e38, 3e38))'],
  ['#1876', 'distance(vec2(3e38, 0.), vec2(-3e38, 0.))'],
  ['#1876', 'cross(vec3(3e38, 3e38, 3e38), vec3(1e38, 2e38, 3e38)).x'],
  ['#1876', 'mix(0., 3e38, 3.)'],
  ['#1876', 'determinant(mat2x2(3e38, 0., 0., 3e38))'],
  ['#1876', 'ldexp(uv.x, 200)'],
  ['#1876', 'f32(extractBits(u32(uv.x), 30, 5))'],
  ['#1876', 'f32(insertBits(u32(uv.x), 1, 30, 5))'],
  ['#1876', 'quantizeToF16(1e10)'],
  ['#1876', 'f32(pack2x16float(vec2(1e10, 0.)))'],
  ['#1876', 'unpack2x16float(0x7c00).x'],
  ['#1876', 'bitcast<f32>(u32(0x7f800000))'],
  ['helper', 'root(-1.)', HELPERS],
  ['helper', 'band(0.25, 0.25, uv.x)', HELPERS],
  ['helper', 'mul(3e38, 10.)', HELPERS],
  ['helper', 'div(1., 0.)', HELPERS],
  ['helper', 'pw(-2., 2.)', HELPERS],
  ['helper', 'ex(100.)', HELPERS],
  ['helper', 'lg(-1.)', HELPERS],
  ['direct D', 'sqrt(-1.)'],
  ['direct D', 'smoothstep(0.25, 0.25, uv.x)'],
  ['direct D', 'acos(1.5)'],
  ['direct D', 'normalize(vec2(0., 0.)).x'],
  ['direct D', '(-2.) ** 0.5'],
  ['run-time edges', 'smoothstep(uv.y, uv.y, uv.x)'],
  ['run-time edges', 'smoothstep(vec3(uv.y), vec3(uv.x), vec3(0.5)).x'],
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
  const line = wgsl.split('\n').filter((l) => /return vec4|let _c|_ts_smoothstep/.test(l));
  console.log(
    `${group} | ${expr} | Tint ${await onTint(wgsl)} | ANGLE ${await onAngle(undefined, glslFs)}\n    ${line.map((l) => l.trim()).join(' ')}`,
  );
}
await browser.close();
server.close();
