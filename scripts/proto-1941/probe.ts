import { compile } from '../../src/compiler/ts/compile.js';
const H = '"use typeshade";\n';
const srcs: Record<string,string> = {
pk_const: `${H}declare const out: storage<u32[], "read_write">;\n@compute([1]) export function main() { out[0] = pack2x16float(vec2(65520., 1.)); }\n`,
pk_rt: `${H}declare const u: uniform<vec4>;\ndeclare const out: storage<u32[], "read_write">;\n@compute([1]) export function main() { out[0] = pack2x16float(vec2(u.x, 1.)); }\n`,
pk_fs: `${H}declare const u: uniform<vec4>;\n@fragment export function fs(): vec4u { return vec4u(pack2x16float(vec2(u.x, 1.)), 0, 0, 0); }\n`,
ix_rt: `${H}declare const u: uniform<vec4>;\ndeclare const k: uniform<vec4i>;\ndeclare const out: storage<f32[], "read_write">;\n@compute([1]) export function main() { let v = vec3(u.x, u.y, u.z); let i = k.x; out[0] = v[i]; }\n`,
ix_fs: `${H}declare const u: uniform<vec4>;\ndeclare const k: uniform<vec4i>;\n@fragment export function fs(): vec4 { let v = vec3(u.x, u.y, u.z); let i = k.x; return vec4(v[i],0,0,1); }\n`,
};
for (const [n,s] of Object.entries(srcs)) { const r = compile(s,{fileName:'a.shade.ts'}); console.log('=== '+n); console.log(r.diagnostics.map(d=>d.code+': '+d.message).join('\n')); console.log(r.wgsl); console.log(r.glsl?.fragment ?? JSON.stringify(Object.keys(r.glsl??{}))); }
