import { bothHalves } from '../../src/testing/both-halves.ts';
const probes: Record<string, string> = {
  'u32 shift by a u32 with a bare literal': `"use typeshade";
declare const o: storage<array<u32>, "read_write">;
@compute([1,1,1]) export function k(): void { let s: u32 = 3; o[0] = 1 << s; }`,
  'vec scalar product read by field': `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
@compute([1,1,1]) export function k(): void { const a = vec2(1, 2) * 2; o[0] = a.x; }`,
  'two vertex entries (WebGPU only)': `"use typeshade";
@vertex export function a(vi: builtin<"vertex_index">): vec4 { return vec4(0,0,0,1); }
@vertex export function b(vi: builtin<"vertex_index">): vec4 { return vec4(0,0,0,1); }
@fragment export function f(p: builtin<"position">): vec4 { return vec4(1); }`,
  'storage texture array write with a layer': `"use typeshade";
declare const t: texture_storage_2d_array<"rgba16float", "write">;
@compute([1,1,1]) export function k(g: builtin<"global_invocation_id">): void { textureStore(t, vec2u(0,0), g.z, vec4(1)); }`,
  'rg16float storage texture': `"use typeshade";
declare const t: texture_storage_2d<"rg16float", "write">;
@compute([1,1,1]) export function k(): void { textureStore(t, vec2u(0,0), vec4(1)); }`,
  'pow call': `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
@compute([1,1,1]) export function k(): void { o[0] = pow(2, 3); }`,
  'vec3 ** f32': `"use typeshade";
declare const o: storage<array<f32>, "read_write">;
@compute([1,1,1]) export function k(): void { const v = vec3(1,2,3) ** 2; o[0] = v.x; }`,
  'reverseBits': `"use typeshade";
declare const o: storage<array<u32>, "read_write">;
@compute([1,1,1]) export function k(): void { o[0] = reverseBits(u32(6)) >> 24; }`,
};
for (const [name, src] of Object.entries(probes)) {
  const r = bothHalves(src);
  console.log(`## ${name}\n  compile: ${r.compiler.join(' | ') || 'ok'}\n  warnings: ${r.result.diagnostics.filter((d) => d.category !== 'error').map((d) => d.code).join(',') || '-'}\n  editor : ${r.editor.join(' | ') || 'ok'}`);
}
{
  const src = `"use typeshade";
declare const d: texture_depth_2d;
@fragment export function f(p: builtin<"position">): vec4 { return vec4(textureLoad(d, vec2i(p.xy), 0)); }`;
  const r = bothHalves(src);
  console.log(`## textureLoad on texture_depth_2d\n  compile: ${r.compiler.join(' | ')}\n  editor : ${r.editor.join(' | ').slice(0, 600)}`);
}
