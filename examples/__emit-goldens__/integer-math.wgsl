struct Grid {
  origin: vec2<i32>,
  span: vec2<u32>,
}

@group(0) @binding(0) var<uniform> grid: Grid;
@group(0) @binding(1) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let _cse1 = (1.0 - (p.y / size.y));
  let uv = vec2<f32>(_cse0, _cse1);
  let at = vec2<i32>(i32((_cse0 * 64.0)), i32((_cse1 * 64.0)));
  let cell = vec2<u32>(u32(at.x), u32(at.y));
  let magnitude = abs(cell);
  let width = abs(grid.span.x);
  let offset = abs((at - grid.origin));
  let squared = dot(offset, offset);
  let spread = dot(magnitude, magnitude);
  let _cse2 = vec2<f32>(0.5, 0.5);
  let _lc0 = (uv - _cse2);
  let radial = dot(_lc0, _lc0);
  let rings = (f32((squared % 97)) / 97.0);
  let bands = (f32((spread % 53u)) / 53.0);
  let edge = (f32((width % 7u)) / 7.0);
  return vec4<f32>(rings, bands, ((edge * 0.5) + (radial * 0.5)), (1.0 - ((f32(squared) * 0.000244140625) * 0.0)));
}
