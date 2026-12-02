import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { compile } from './compiler/ts/compile.js';
const src = `"use typeshade"
function bandv(lo: vec2, hi: vec2, x: vec2): vec2 { return smoothstep(lo, hi, x); }
function band3(lo: vec3, hi: vec3, x: vec3): vec3 { return smoothstep(lo, hi, x); }
function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
@fragment export function fs(uv: location<0, vec2>): vec4 {
  return vec4(bandv(vec2(0., .5), vec2(1., .5), uv), band(uv.x, uv.y, uv.x), band3(vec3(uv, 1.), vec3(uv, 1.), vec3(uv, 1.)).x);
}
`;
it('probe', () => {
  const r = compile(src);
  writeFileSync(
    process.env.PROBE_OUT!,
    (r.glsl?.fragment ?? '') + '\n' + (r.wgsl ?? '') + JSON.stringify(r.diagnostics),
  );
});
