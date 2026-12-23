const WEIGHTS: f32 = 4.0;

struct _Pad16_f32 {
  @size(16) v: f32,
}

struct Palette {
  count: f32,
  @align(16) weights: array<_Pad16_f32, 4>,
  stops: array<vec4<f32>, 2>,
}

@group(0) @binding(0) var<uniform> U: Palette;
@group(0) @binding(1) var<uniform> size: vec2<f32>;

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let acc_1 = U.weights[0].v;
  let acc_2 = (acc_1 + (U.weights[1].v * 2.0));
  let acc_3 = (acc_2 + (U.weights[2].v * 3.0));
  let acc_4 = (acc_3 + (U.weights[3].v * 4.0));
  let ramp = mix(U.stops[0], U.stops[1], clamp(_cse0, 0.0, 1.0));
  return (ramp * (acc_4 / max(U.count, 1.0)));
}
