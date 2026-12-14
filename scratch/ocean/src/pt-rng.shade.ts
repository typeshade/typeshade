"use typeshade";

export class Rng {
  state: u32;
}

export function nextUnit(r: Rng): f32 {
  r.state = r.state * 0x2c9277b5 + 0xac564b05;
  const word = ((r.state >> ((r.state >> 28) + 4)) ^ r.state) * 0x108ef2d9;
  const out = (word >> 22) ^ word;
  return (f32(out >> 8) + 0.5) * 5.9604644775390625e-8;
}

export function rngFor(a: u32, b: u32, c: u32): Rng {
  const x = (a ^ (a >> 16)) * 0x85ebca77;
  const y = (x ^ (x >> 13) ^ (b * 0x9e3779b1)) * 0xc2b2ae3d;
  const z = (y ^ (y >> 16) ^ (c * 0x27d4eb2f)) * 0x165667b1;
  return { state: z ^ (z >> 15) };
}
