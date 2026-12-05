var<private> seed: u32 = 7u;

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn next() -> f32 {
  seed = ((seed * 1664525u) + 1013904223u);
  return (f32((seed >> 8u)) * 5.960464477539063e-8);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let cell = vec2<u32>(u32((((((2.0 * p.x) / size.x) - 1.0) + 1.0) * 32.0)), u32((((1.0 - ((2.0 * p.y) / size.y)) + 1.0) * 32.0)));
  seed = (((cell.x * 1973u) + (cell.y * 9277u)) + 26699u);
  let r = next();
  let g = next();
  let b = next();
  return vec4<f32>(r, g, b, 1.0);
}
