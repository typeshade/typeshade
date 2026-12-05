"use typeshade";

interface Color { color: vec4; }

class Sample {
  private value: f32 | null;
  constructor(value: f32 | null) { this.value = value; }
  get amount(): f32 | null { return this.value; }
}

function sample(x: f32): Sample | null {
  if (x < 0.333) { return null; }
  return new Sample(x < 0.666 ? null : x);
}

function tint(value?: f32 | null): vec3 {
  if (value === undefined) { return vec3(0.8, 0.1, 0.1); }
  if (value === null) { return vec3(0.1, 0.8, 0.1); }
  return vec3(0.1, 0.1, value);
}

declare const size: uniform<vec2>;

@fragment
export function fs(p: builtin<"position">): Color {
  const uv = vec2(p.x / size.x, 1 - p.y / size.y);
  const value = sample(uv.x)?.amount;
  return { color: vec4(tint(value), 1) };
}
