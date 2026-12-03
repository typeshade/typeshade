import { chromium } from 'playwright';
import { gateBrowserSettings } from './gate-browser.js';
import { compile } from '../src/compiler/ts/compile.js';
import { emitModule } from '../src/core/backends/wgsl.js';

const H = '"use typeshade";\n';
const T = 'declare const t: texture_2d<f32>;\ndeclare const smp: sampler;\n';
const FS = '@fragment export function fs(uv: location<0, vec2>): vec4 {';
const cases: [string, string][] = [
  ['A+B', `${H}const K: f32 = sqrt(-1.);\nconst L = K * 2;\nlet v: f32 = acos(1.5);\n${FS} v = v + 1; return vec4(K, L, v, 1); }\n`],
  ['C mix', `${H}const M: f32 = mix(0., 3e38, 3.);\n${FS} return vec4(M, 0, 0, 1); }\n`],
  ...['sqrt(-1.)', 'acos(1.5)', '1. / 0.', '1. % 0.', 'exp(100.)', '10. ** 40.', '3e38 * 10.', '3e38 + 3e38'].map((f, i): [string, string] => [`D K${i}=${f}`, `${H}const K${i}: f32 = ${f};\n${FS} return vec4(K${i}, 0, 0, 1); }\n`]),
  ['control: emitModule(compile().module) of K=sqrt(-1.)', `${H}const K: f32 = sqrt(-1.);\n${FS} return vec4(K, 0, 0, 1); }\n`],
  ['E var mix', `${H}let v: f32 = mix(0., 3e38, 3.);\n${FS} v = v + 1; return vec4(v, 0, 0, 1); }\n`],
  ['F2 helper', `${H}const K: f32 = sqrt(-1.);\nconst L = K * 2;\nconst M: f32 = mix(0., 3e38, 3.);\nlet v: f32 = acos(1.5);\nfunction readK(x: f32): f32 { let s = 0.; for (let i = 0; i < 4; i++) { s = s + K + L + M + x; } return s; }\n@vertex export function vs(i: builtin<"vertex_index">): vec4 { v = v + 1; return vec4(L, M, v, 1); }\n@fragment export function fs(): vec4 { v = v + 1; return vec4(K, L, readK(v), 1); }\n`],
  ['F7A guard on lifted const', `${H}${T}const K: f32 = sqrt(-1.);\n${FS} if (K > 0.) { return textureSample(t, smp, uv); } return vec4(0.); }\n`],
  ['F7B guard on lifted var', `${H}${T}let v: f32 = acos(1.5);\n${FS} if (v > 0.) { return textureSample(t, smp, uv); } return vec4(0.); }\n`],
  ['F7C guard in helper reading lifted var (loop keeps it out of the inliner)', `${H}${T}let v: f32 = acos(1.5);\nfunction g(uv: vec2): vec4 { let s = vec4(0.); for (let i = 0; i < 3; i++) { if (v > 0.) { s = s + textureSample(t, smp, uv); } } return s; }\n${FS} return g(uv); }\n`],
  ['F5 compute', `${H}const K: f32 = sqrt(-1.);\nlet v: f32 = acos(1.5);\ndeclare const out: storage<f32[], "read_write">;\n@compute([1]) export function main() { v = v + 1; out[0] = K; out[1] = v; }\n`],
];
const settings = gateBrowserSettings(process.env);
const browser = await chromium.launch(settings.launch);
const page = await browser.newPage();
await page.route('https://gate.test/', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
await page.goto('https://gate.test/');
const out = await page.evaluate(async (items) => {
  const res: string[] = [];
  const adapter = await (navigator as any).gpu?.requestAdapter();
  const device = adapter ? await adapter.requestDevice() : undefined;
  const gl = document.createElement('canvas').getContext('webgl2') as WebGL2RenderingContext | null;
  for (const it of items) {
    let w = 'no-webgpu';
    if (device) {
      const m = device.createShaderModule({ code: it.wgsl });
      const info = await m.getCompilationInfo();
      const errs = info.messages.filter((x: any) => x.type === 'error');
      w = errs.length === 0 ? 'Tint ok' : 'Tint ERROR ' + errs.map((e: any) => e.message).join(' | ').slice(0, 200);
    }
    let g = 'no-webgl2';
    if (gl && it.fs) {
      const sh = (t: number, s: string) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); return o; };
      const parts: string[] = [];
      for (const [label, t, src] of [['vertex', gl.VERTEX_SHADER, it.vs], ['fragment', gl.FRAGMENT_SHADER, it.fs]] as const) {
        if (src === undefined || !/void main\(/.test(src)) { parts.push(label + ' none'); continue; }
        const o = sh(t, src);
        parts.push(gl.getShaderParameter(o, gl.COMPILE_STATUS) ? label + ' ANGLE ok' : label + ' ANGLE ERROR ' + (gl.getShaderInfoLog(o) ?? '').slice(0, 160));
      }
      g = parts.join(', ');
    } else if (!it.fs) g = 'no GLSL program';
    res.push(`${it.name}: ${w}; ${g}${it.diag !== '' ? '; compile: ' + it.diag : ''}`);
  }
  return res;
}, cases.map(([name, src]) => {
  const r = compile(src, { fileName: 't.shade.ts' });
  return { name, wgsl: name.startsWith('control') ? emitModule(r.module) : (r.wgsl ?? ''), vs: r.glsl?.vertex, fs: r.glsl?.fragment, diag: r.diagnostics.map((d) => `${d.code}: ${d.message}`).join(' | ').slice(0, 260) };
}));
console.log(out.join('\n'));
await browser.close();
