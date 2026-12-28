export const MODULE_OBJECT_NAME_SOURCES: readonly {
  readonly id: string;
  readonly source: string;
}[] = [
  {
    id: 'module-object-names/override parameter',
    source: `"use typeshade";
const K: override<f32> = 7.;
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
function g(a: f32): f32 { return a * K; }
function h(K: f32, n: i32): f32 {
  let r = K;
  for (let i = 0; i < n; i++) { r = r * 1.5 + K; if (r > 900.) { return r; } }
  return r;
}
@fragment export function fs(uv: location<0, vec2>): vec4 { return vec4(g(uv.x) + h(uv.y, 4), 0., 0., 1.); }
`,
  },
  {
    id: 'module-object-names/declared builtin type names',
    source: `"use typeshade";
export interface vec3 { q: vec2f; k: mat3 }
export enum u32 { A, B = 3 }
class vec4<T> { constructor(public held: T) {} get(): T { return this.held; } }
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
declare const u: uniform<vec3>;
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4f(x, x, 0., 1.), uv: vec2(x, x) };
}
function g(v: vec3, w: vec3f, e: u32): f32 {
  const twice = w * 2.;
  const first = new vec4<vec3>(v);
  const second = new vec4<vec3f>(twice);
  return first.get().q.x + second.get().y + (e === u32.B ? 1. : 0.);
}
@fragment export function fs(uv: location<0, vec2>): vec4f {
  return vec4f(g(u, vec3(uv, 1.), u32.B), u.k[0].xy, 1.);
}
`,
  },
];
