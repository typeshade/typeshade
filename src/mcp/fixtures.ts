export const CLEAN = `"use typeshade";

class Color {
  color: location<0, vec4>;
}

export function tint(x: f32): f32 {
  return x * 0.5;
}

@fragment
export function fs(): Color {
  return { color: vec4(tint(1.), 0., 0., 1.) };
}
`;

export const BROKEN = `"use typeshade";

@fragment
export function fs(): f32 {
  const a = nope(1.);
  let v: vec2 = vec3(1.);
  return a;
}
`;

export const KERNEL = `"use typeshade";

class Camera {
  scale: f32;
  offset: vec3;
}

declare const camera: uniform<Camera>;
declare const pixels: storage<array<f32>, "read_write">;

@compute([64, 1, 1])
export function paint(gid: builtin<"global_invocation_id">) {
  const i = gid.x;
  pixels[i] = pixels[i] * camera.scale + camera.offset.x;
}
`;

export const LOGGING = `"use typeshade";
@compute([4])
export function main(gid: builtin<"global_invocation_id">): void {
  const x = f32(gid.x) * 1.5;
  console.log("i =", gid.x, x);
  if (gid.x > 1) {
    console.warn("big", vec2(x, 2.));
  }
}
`;

export const TABLE = `"use typeshade";
class P {
  pos: vec2;
  speed: f32;
}
@compute([1])
export function main(): void {
  const ps: array<P, 2> = [{ pos: vec2(1., 2.), speed: 3. }, { pos: vec2(4., 5.), speed: 6. }];
  const m = mat2x2(1., 2., 3., 4.);
  console.table(ps);
  console.table(m);
}
`;

export const GRADIENT = `"use typeshade";

class Tint {
  gain: f32;
}

class Out {
  color: location<0, vec4>;
}

declare const tint: uniform<Tint>;

@fragment
export function fs(pos: builtin<"position">): Out {
  const u = pos.x / 100.5;
  const v = pos.y / 101.;
  return { color: vec4(u, v, 0., 1.) * tint.gain };
}
`;

export const FLOAT = `"use typeshade";

export function half(): f32 {
  let x = 1.;
  return x * 0.5;
}
`;

export const REFERENCES = `"use typeshade";

class Pair {
  a: f32;
  b: f32;
}

function swap(p: Pair): void {
  const t = p.a;
  p.a = p.b;
  p.b = t;
}

function add(a: f32, b: f32): f32 {
  return a + b;
}

export function demo(): f32 {
  let p = new Pair();
  p.a = 1.;
  p.b = 2.;
  swap(p);
  let s: f32;
  s = add(p.a, p.b);
  return p.a + s;
}
`;

export const LIB = `"use typeshade";

export function double(x: f32): f32 {
  return x * 2.;
}
`;

export const MAIN = `"use typeshade";

import { double } from './lib.shade.js';

export function same(x: f32): f32 {
  return double(x) * 0.5;
}
`;

export const BARE_UNIFORM = `"use typeshade";

class Color {
  color: location<0, vec4>;
}

declare const tint: uniform<vec4>;

@fragment
export function fs(): Color {
  return { color: tint };
}
`;

export const TEXTURE_1D = `"use typeshade";

class Color {
  color: location<0, vec4>;
}

declare const ramp: texture_1d<f32>;

@fragment
export function fs(): Color {
  return { color: textureLoad(ramp, 0, 0) };
}
`;

export const DERIVATIVE = `"use typeshade";

class Color {
  color: location<0, vec4>;
}

@fragment
export function fs(pos: builtin<"position">): Color {
  const w = fwidth(pos.x);
  return { color: vec4(w, 0., 0., 1.) };
}
`;

export const RUNAWAY = `"use typeshade";

export function heavy(seed: f32): f32 {
  let acc: f32 = seed;
  for (let i = 0; i < 256; i++) {
    for (let j = 0; j < 256; j++) {
      for (let k = 0; k < 256; k++) {
        acc = acc + 1.;
      }
    }
  }
  return acc;
}

declare const out: storage<array<f32>, "read_write">;

@compute([1])
export function spin(gid: builtin<"global_invocation_id">) {
  out[gid.x] = heavy(0.);
}
`;

export const PLAIN = `export const answer = 42;
`;
