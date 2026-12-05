const WARM: vec3<f32> = vec3<f32>(1.0, 0.72, 0.42);

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn bands(uv: vec2<f32>, tint: vec3<f32>, count: f32) -> vec3<f32> {
  let t = ((fract((uv.y * count)) * 0.35) + 0.65);
  return (tint * t);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (((2.0 * p.x) / size.x) - 1.0);
  let uv = vec2<f32>(_cse0, (1.0 - ((2.0 * p.y) / size.y)));
  let cool = bands(uv, vec3<f32>(0.38, 0.6, 1.0), 10.0);
  let warm = bands(uv, WARM, 6.0);
  let mixed = mix(cool, warm, smoothstep(-1.0, 1.0, _cse0));
  let lit = (mixed * (1.0 - (0.8 * smoothstep(0.0, 1.35, dot(uv, uv)))));
  return vec4<f32>(pow(max(lit, vec3<f32>(0.0)), vec3<f32>(0.45454545454545453)), 1.0);
}
