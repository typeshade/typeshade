const TILES: u32 = 8u;
const PHASE: i32 = -3;
const GAMMA: f32 = 2.2;
const INVERT: bool = true;

@group(0) @binding(0) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let _cse1 = (1.0 - (p.y / size.y));
  let _cse2 = f32(TILES);
  let cx = u32((_cse0 * _cse2));
  let cy = u32((_cse1 * _cse2));
  let parity = (((cx + cy) + u32((PHASE + 8))) & 1u);
  let ramp = pow(_cse1, GAMMA);
  let dark = (ramp * 0.25);
  let v = select(select(dark, ramp, INVERT), select(ramp, dark, INVERT), (parity == 0u));
  return vec4<f32>(v, v, v, 1.0);
}
