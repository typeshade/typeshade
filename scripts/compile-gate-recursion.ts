export const RECURSION_SOURCE = `"use typeshade";
interface VsOut {
  pos: builtin<"position">;
  uv: location<0, vec2>;
}
function walk(n: u32): u32 {
  let t: u32 = 0;
  for (let i = 0; i < 4; i++) {
    if (i == 2) { continue; }
    if (n > 0) { t += walk(n - 1); }
    t += 1;
  }
  return t;
}
function below(n: u32): bool { return n == 0 || (n % 7 != 6 && below(n - 1)); }
function stretch(v: vec3, n: u32): vec3 {
  if (n == 0) { return v; }
  const w = v * 2.;
  return stretch(w, n - 1) + v;
}
function pick(n: u32): u32 {
  switch (n % 3) {
    case 0: return n == 0 ? 0 : pick(n - 1) + 1;
    case 1: return pick(n - 1) + 10;
    default: return pick(n - 1) + 100;
  }
}
function turn(b: array<f32, 2>, n: u32): array<f32, 2> {
  if (n == 0) { return b; }
  const c: array<f32, 2> = [b[1], b[0] + 1.];
  const d = turn(c, n - 1);
  return [d[0] + b[n % 2], d[1]];
}
function a(n: u32): u32 { return n == 0 ? 1 : b(n - 1) + 1; }
function b(n: u32): u32 { return n == 0 ? 2 : c(n - 1) + 2; }
function c(n: u32): u32 { return n == 0 ? 3 : a(n - 1) + 3; }
@vertex export function vs(i: builtin<"vertex_index">): VsOut {
  const x = f32(i) * 0.5;
  return { pos: vec4(x, x, 0., 1.), uv: vec2(x, x) };
}
@fragment export function fs(uv: location<0, vec2>): vec4 {
  const n = u32(uv.x * 4.) % 5;
  const s = stretch(vec3(1., 1., 1.), n);
  const h: array<f32, 2> = [uv.x, uv.y];
  return vec4(f32(walk(n)) * 0.001 + s.x * 0.001, f32(pick(n)) * 0.001 + (below(n) ? 1. : 0.), f32(a(n) + b(n)) * 0.01, turn(h, n)[0] * 0.01);
}
`;
