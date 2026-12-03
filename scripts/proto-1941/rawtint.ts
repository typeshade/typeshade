import { chromium } from 'playwright';
import { gateBrowserSettings } from '../gate-browser.js';
const srcs: Record<string, string> = {
  'raw WGSL pack2x16float(vec2<f32>(65520.0, 1.0)) in an expression': `@group(0) @binding(0) var<storage, read_write> o: array<u32>;\n@compute @workgroup_size(1) fn main() { o[0] = pack2x16float(vec2<f32>(65520.0, 1.0)); }`,
  'raw WGSL pack2x16float(vec2<f32>(1e10, 0.0))': `@group(0) @binding(0) var<storage, read_write> o: array<u32>;\n@compute @workgroup_size(1) fn main() { o[0] = pack2x16float(vec2<f32>(1e10, 0.0)); }`,
  'raw WGSL const vec index past end: let v = vec3<f32>(1.,2.,3.); v[3]': `@group(0) @binding(0) var<storage, read_write> o: array<f32>;\n@compute @workgroup_size(1) fn main() { let v = vec3<f32>(1.,2.,3.); o[0] = v[3]; }`,
  'raw WGSL const vec index -1': `@group(0) @binding(0) var<storage, read_write> o: array<f32>;\n@compute @workgroup_size(1) fn main() { let v = vec3<f32>(1.,2.,3.); o[0] = v[-1]; }`,
};
const s = gateBrowserSettings(process.env); const b = await chromium.launch(s.launch); const p = await b.newPage();
await p.route('https://gate.test/', (r) => r.fulfill({ body: '<html></html>', contentType: 'text/html' })); await p.goto('https://gate.test/');
console.log(await p.evaluate(async (items) => { const d = await (await (navigator as any).gpu.requestAdapter()).requestDevice(); const out: string[] = []; for (const [k, v] of items) { const ci = await d.createShaderModule({ code: v }).getCompilationInfo(); const e = ci.messages.filter((m: any) => m.type === 'error'); out.push(k + ' => ' + (e.length ? 'REFUSED ' + e.map((m: any) => m.message).join(' | ') : 'accepts')); } return out.join('\n'); }, Object.entries(srcs)));
await b.close();
