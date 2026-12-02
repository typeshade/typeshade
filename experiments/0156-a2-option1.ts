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

const HELPERS = `function h(a: f32): f32 { return sqrt(sin(a) - 2.); }
function g(a: f32): f32 { return acos(sqrt(a)); }
function w(a: f32): f32 { return sin(a) * 2.; }
function v(a: f32): f32 { return sqrt(cos(a)); }
function b1(a: f32): f32 { return acos(sin(a)); }
function b2(a: f32): f32 { return acos(cos(a) + 1e-8); }
function b3(a: f32): f32 { return sqrt(cos(a) - 1e-17); }
function b4(a: f32): f32 { return log(sin(a)); }
function b5(a: f32): f32 { return acos(cos(a) + 1e-7); }
function b6(a: f32): f32 { return sqrt(cos(a) - 1e-7); }
function b7(a: f32): f32 { return sqrt(cos(a) - 1e-5); }
function b8(a: f32): f32 { return log(sin(a) - 1e-7); }
`;

const FORMS: readonly (readonly [string, string, string?])[] = [
  ['ex', 'h(0.)', HELPERS],
  ['ex', 'g(4.)', HELPERS],
  ['in', 'w(1.)', HELPERS],
  ['in', 'v(0.)', HELPERS],
  ['bd', 'b1(1.5707963267948966)', HELPERS],
  ['bd', 'b2(0.)', HELPERS],
  ['bd', 'b3(1.5707963267948966)', HELPERS],
  ['bd', 'b4(3.141592653589793)', HELPERS],
  ['bd', 'b5(0.)', HELPERS],
  ['bd', 'b6(0.)', HELPERS],
  ['bd', 'b7(1.5707963267948966)', HELPERS],
  ['bd', 'b8(1.5707963267948966)', HELPERS],
  ['bd', 'b3(0.)', HELPERS],
  ['f64', 'g(1.0000000001)', HELPERS],
  ['f64', 'g(1.00000001)', HELPERS],
  ['f64', 'sqrt(1.0000000001)', HELPERS],
  ['f64', 'acos(sqrt(1.0000000001))', HELPERS],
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
  const fsAt = wgsl.indexOf('fn fs');
  const line = wgsl.slice(fsAt).split('\n').filter((l) => /return|let _c/.test(l) && !/^\s*\}/.test(l));
  const gl = glslFs.split('\n').filter((l) => /_c\d+ =|_FragColor|fragColor|vec4\(/.test(l));
  console.log(
    `${group} | ${expr} | Tint ${await onTint(wgsl)} | ANGLE ${await onAngle(undefined, glslFs)}\n    WGSL ${line.map((l) => l.trim()).join(' ')}\n    GLSL ${gl.map((l) => l.trim()).join(' ')}`,
  );
}
await browser.close();
server.close();
