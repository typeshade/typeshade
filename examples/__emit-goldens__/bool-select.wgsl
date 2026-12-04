@group(0) @binding(0) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (1.0 - (p.y / size.y));
  let _cse2 = (p.x / size.x);
  let uv = vec2<f32>(_cse2, _cse0);
  let past = (uv > vec2<f32>(0.5, 0.5));
  let cool = vec3<f32>(0.1, 0.3, 0.8);
  let warm = vec3<f32>(0.9, 0.5, 0.1);
  let _cse1 = (_cse2 > 0.5);
  let mask = vec3<bool>(_cse1, _cse1, (_cse0 > 0.5));
  var color: vec3<f32> = select(cool, warm, mask);
  if (all(past)) {
    color = (color * 1.2);
  } else if ((any(past) == false)) {
    color = (color * 0.6);
  }
  return vec4<f32>(color, 1.0);
}
