"use typeshade";

interface Globals {
  viewProj: mat4;
  boundsMin: vec4;
  boundsStep: vec4;
  sun: vec4;
  options: vec4;
}

declare const g: uniform<Globals>;
declare const vertexWords: storage<array<u32>>;
declare const indexWords: storage<array<u32>>;
declare const copies: storage<array<vec4>>;

interface VsOut {
  pos: builtin<"position">;
  normal: vec3;
  level: f32;
  height: f32;
  copy: f32;
}

function octDecode(packed: u32): vec3 {
  const e = vec2(f32(packed & 255) / 127.5 - 1., f32((packed >> 8) & 255) / 127.5 - 1.);
  const n = vec3(e.x, e.y, 1. - abs(e.x) - abs(e.y));
  const t = max(-n.z, 0.);
  const fx = n.x >= 0. ? -t : t;
  const fy = n.y >= 0. ? -t : t;
  return normalize(vec3(n.x + fx, n.y + fy, n.z));
}

@vertex
export function vs(vi: builtin<"vertex_index">, inst: builtin<"instance_index">): VsOut {
  const copy = inst & 65535;
  const level = inst >> 16;
  const id = indexWords[vi];
  const w0 = vertexWords[id * 2];
  const w1 = vertexWords[id * 2 + 1];
  const q = vec3(f32(w0 & 65535), f32(w0 >> 16), f32(w1 & 65535));
  const local = g.boundsMin.xyz + q * g.boundsStep.xyz;
  const c0 = copies[copy * 4];
  const c1 = copies[copy * 4 + 1];
  const c2 = copies[copy * 4 + 2];
  const c3 = copies[copy * 4 + 3];
  const world = c0.xyz * local.x + c1.xyz * local.y + c2.xyz * local.z + c3.xyz;
  const nl = octDecode(w1 >> 16);
  const nw = c0.xyz * nl.x + c1.xyz * nl.y + c2.xyz * nl.z;
  return { pos: g.viewProj * vec4(world, 1.), normal: nw, level: f32(level), height: world.y, copy: f32(copy) };
}

function levelTint(level: f32): vec3 {
  const k = level / 6.;
  return vec3(0.35 + 0.65 * k, 0.75 - 0.5 * abs(k - 0.5), 1. - 0.7 * k);
}

@fragment
export function fs(vo: VsOut): vec4 {
  const n = normalize(vo.normal);
  const sun = max(dot(n, g.sun.xyz), 0.);
  const sky = 0.5 + 0.5 * n.y;
  const base = mix(vec3(0.42, 0.38, 0.33), vec3(0.62, 0.58, 0.5), clamp(vo.height * 0.4 + 0.5, 0., 1.));
  const lit = base * (0.25 * sky + 0.85 * sun);
  const color = mix(lit, levelTint(vo.level) * (0.2 + 0.8 * sun), g.options.x);
  return vec4(color, 1.);
}
