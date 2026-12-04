@group(0) @binding(0) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let uv = (vec2<f32>((p.x / size.x), (1.0 - (p.y / size.y))) * 0.5);
  let scaled = (uv * 4.0);
  let cell = vec2<u32>(scaled);
  let back = vec2<f32>(cell);
  let shade = ((back.x + back.y) / 6.0);
  return vec4<f32>(shade, (1.0 - shade), 0.35, 1.0);
}
