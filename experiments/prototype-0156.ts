import { compile } from '../src/compiler/ts/compile.js';
const cases: Record<string, string> = {
  example: `"use typeshade";
function root(a: f32): f32 { return sqrt(a); }
function band(lo: f32, hi: f32, x: f32): f32 { return smoothstep(lo, hi, x); }
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(root(-1) + band(0.25, 0.25, uv.x), 0, 0, 1); }`,
  mul: `"use typeshade";
function h(a: f32, b: f32): f32 { return a * b; }
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(h(3e38, 10.) + uv.x, 0, 0, 1); }`,
  div: `"use typeshade";
function h(a: f32, b: f32): f32 { return a / b; }
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(h(1., 0.) + uv.x, 0, 0, 1); }`,
  ldexp: `"use typeshade";
function h(x: f32, e: i32): f32 { return ldexp(x, e); }
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(h(uv.x, 200), 0, 0, 1); }`,
  length: `"use typeshade";
@fragment
export function fs(uv: location<0, vec2>): vec4 { return vec4(length(vec2(3., 4.)) + uv.x, 0, 0, 1); }`,
  vecsmooth: `"use typeshade";
function b(lo: vec2, hi: vec2, x: vec2): vec2 { return smoothstep(lo, hi, x); }
@fragment
export function fs(uv: location<0, vec2>): vec4 { const s = b(vec2(0.5, 0.5), vec2(0.5), uv) + b(vec2(0.25, 0.75), vec2(0.5, 0.75), uv); return vec4(s.x, s.y, 0, 1); }`,
  loop: `"use typeshade";
function r(a: f32): f32 { return sqrt(a); }
@fragment
export function fs(uv: location<0, vec2>): vec4 {
  let s = 0.;
  for (let i = 0; i < 3; i++) { if (uv.x > 0.5) { s += r(-2.); } else if (r(-3.) > 0.) { s += 1.; } }
  return vec4(s, 0, 0, 1);
}`,
};
const only = process.argv[2];
for (const [k, src] of Object.entries(cases)) {
  if (only && only !== k) continue;
  const r = compile(src);
  console.log('=====', k, r.diagnostics.map((d) => d.message).join('|'));
  console.log(r.wgsl);
  console.log(r.glsl?.fragment);
}
