@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn discardOutsideCircle(p: vec2<f32>) -> vec4<f32> {
  let r = length(p);
  if ((r > 1.0)) {
    discard;
  }
  let edge = fwidth(r);
  let rim = saturate(((1.0 - r) / (edge + 0.0001)));
  let fall = (exp2(((-r) * 2.0)) * (1.0 - pow(r, 2.0)));
  let tint = mix(vec3<f32>(0.06, 0.1, 0.35), vec3<f32>(1.0), vec3<f32>(fall));
  let shaded = (tint * rim);
  return vec4<f32>(shaded, 1.0);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = vec2<f32>((((2.0 * p.x) / size.x) - 1.0), (1.0 - ((2.0 * p.y) / size.y)));
  return discardOutsideCircle(uv);
}
