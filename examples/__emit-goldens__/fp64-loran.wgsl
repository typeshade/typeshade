struct Uniforms {
  @align(16) center: DF64Vec2,
  @align(16) st_a: DF64Vec2,
  @align(16) st_b: DF64Vec2,
  resolution: vec2<f32>,
  zoom_exp: f32,
  fp64: f32,
}

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

struct DF64Vec2 {
  hi: vec2<f32>,
  lo: vec2<f32>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var _fp64: texture_2d<f32>;

fn _smoothstep_f32(lo: f32, hi: f32, x: f32) -> f32 {
  return select(smoothstep(lo, hi, x), f32((x > lo)), (lo == hi));
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VsOut {
  let _cse0 = ((f32((vi & 1u)) * 4.0) - 1.0);
  let _cse1 = ((f32((vi >> 1u)) * 4.0) - 1.0);
  return VsOut(vec4<f32>(_cse0, _cse1, 0.0, 1.0), vec2<f32>(((_cse0 * 0.5) + 0.5), ((_cse1 * 0.5) + 0.5)));
}

@fragment
fn fs_loran(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _v0 = pow(10.0, (-u.zoom_exp));
  let _v1 = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let _v2 = (_v1 - select(1.0, 0.0, _cse0));
  let _v3 = ((_v2 - 0.5) * _v0);
  let _v4 = (((vo.uv.y - 0.5) * _v0) * ((u.resolution.y / u.resolution.x) * 2.0));
  let _v5 = (_cse0 || (u.fp64 < 0.5));
  let _cse1 = vec2<f32>(u.center.hi.x, u.center.lo.x);
  let _cse2 = vec2<f32>(u.center.hi.y, u.center.lo.y);
  let _v6 = df64_v2_of11(df64_add(_cse1, vec2<f32>(_v3, 0.0), _fp64_g), df64_add(_cse2, vec2<f32>(_v4, 0.0), _fp64_g));
  let _v7 = df64_v2_length(df64_v2_sub(_v6, df64_v2_settle(u.st_a, _fp64_g), _fp64_g), _fp64_g);
  let _v8 = df64_v2_length(df64_v2_sub(_v6, df64_v2_settle(u.st_b, _fp64_g), _fp64_g), _fp64_g);
  let _v9 = df64_narrow(df64_fract((df64_sub(_v7, _v8, _fp64_g) * 0.25), _fp64_g));
  let _v10 = df64_narrow(df64_fract((df64_add(_v7, _v8, _fp64_g) * 0.0625), _fp64_g));
  let _v11 = vec2<f32>((df64_narrow(_cse1) + _v3), (df64_narrow(_cse2) + _v4));
  let _v12 = length((_v11 - vec2<f32>(df64_narrow(vec2<f32>(u.st_a.hi.x, u.st_a.lo.x)), df64_narrow(vec2<f32>(u.st_a.hi.y, u.st_a.lo.y)))));
  let _v13 = length((_v11 - vec2<f32>(df64_narrow(vec2<f32>(u.st_b.hi.x, u.st_b.lo.x)), df64_narrow(vec2<f32>(u.st_b.hi.y, u.st_b.lo.y)))));
  let _v14 = fract(((_v12 - _v13) * 0.25));
  let _v15 = fract(((_v12 + _v13) * 0.0625));
  let _v16 = select(_v9, _v14, _v5);
  let _v17 = select(_v10, _v15, _v5);
  let _v18 = min(_v16, (1.0 - _v16));
  let _v19 = min(_v17, (1.0 - _v17));
  let _v20 = ((fwidth(_v18) * 1.2) + 0.0001);
  let _v21 = ((fwidth(_v19) * 1.2) + 0.0001);
  let _v22 = (1.0 - _smoothstep_f32(0.0, _v20, _v18));
  let _v23 = (1.0 - _smoothstep_f32(0.0, _v21, _v19));
  let _v24 = mix(vec3<f32>(0.02, 0.07, 0.13), vec3<f32>(0.04, 0.12, 0.2), vo.uv.y);
  return vec4<f32>((((_v24 + (vec3<f32>(0.0, 0.06, 0.08) * _v16)) + (vec3<f32>(0.25, 0.95, 0.95) * (_v22 * 0.9))) + (vec3<f32>(0.95, 0.7, 0.25) * (_v23 * 0.35))), 1.0);
}

fn df64_twoSum(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (a + b);
  let _v1 = (((_v0 * _fp64_g) - a) * _fp64_g);
  let _v2 = (((a - ((_v0 - _v1) * _fp64_g)) * _fp64_g) + (b - _v1));
  return vec2<f32>(_v0, _v2);
}

fn df64_quickTwoSum(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = ((a + b) * _fp64_g);
  let _v1 = (b - ((_v0 - a) * _fp64_g));
  return vec2<f32>(_v0, _v1);
}

fn df64_addInRange(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_twoSum(a.x, b.x, _fp64_g);
  let _v1 = df64_twoSum(a.y, b.y, _fp64_g);
  let _v2 = df64_quickTwoSum(_v0.x, (_v0.y + _v1.x), _fp64_g);
  return df64_quickTwoSum(_v2.x, (_v2.y + _v1.y), _fp64_g);
}

fn df64_add(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_addInRange(a, b, _fp64_g);
  return select(vec2<f32>(((a.x + b.x) * 1.0000001192092896), 0.0), _v0, ((bitcast<u32>(_v0.x) & 2147483647u) < 2139095040u));
}

fn df64_fract(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  let _v1 = (_v0 == a.x);
  let _v2 = select(a.x, a.y, _v1);
  let _v3 = select(_v0, floor(a.y), _v1);
  let _v4 = df64_quickTwoSum((-_v3), _v2, _fp64_g);
  return df64_quickTwoSum(_v4.x, (_v4.y + select(a.y, (a.x - _v0), _v1)), _fp64_g);
}

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
}

fn df64_sub(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_add(a, (-b), _fp64_g);
}

fn df64_split(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = bitcast<f32>((bitcast<u32>(a) & 4294963200u));
  let _v1 = ((a * _fp64_g) - _v0);
  return vec2<f32>(_v0, _v1);
}

fn df64_twoSqrInRange(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (a * a);
  let _v1 = df64_split(a, _fp64_g);
  let _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2<f32>(_v0, _v2);
}

fn df64_lessPair(a: f32, b: vec2<f32>, _fp64_g: f32) -> f32 {
  return (((a - b.x) * _fp64_g) - b.y);
}

fn df64_twoProdInRange(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (a * b);
  let _v1 = df64_split(a, _fp64_g);
  let _v2 = df64_split(b, _fp64_g);
  let _v3 = (((((_v1.x * _v2.x) - _v0) + (_v1.x * _v2.y)) + (_v1.y * _v2.x)) + (_v1.y * _v2.y));
  return vec2<f32>(_v0, _v3);
}

fn df64_sqrt(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (min((bitcast<u32>(abs(a.x)) >> 24u), 126u) << 24u);
  let _v1 = (_v0 >> 1u);
  let _v2 = bitcast<f32>((2122317824u - _v0));
  let _v3 = (a * _v2);
  let _v4 = inverseSqrt(_v3.x);
  let _v5 = (_v4 * 0.5);
  let _v6 = (_v3.x * _v4);
  let _cse0 = (a.x == 0.0);
  let _guard0 = (_cse0 == false);
  var _v7: vec2<f32>;
  if (_guard0) {
    _v7 = df64_twoSqrInRange(_v6, _fp64_g);
  }
  var _v8: vec2<f32>;
  if (_guard0) {
    _v8 = df64_twoSum(((_v3.x - _v7.x) * _fp64_g), (-_v7.y), _fp64_g);
  }
  var _v9: vec2<f32>;
  if (_guard0) {
    _v9 = df64_twoSum(_v8.x, _v3.y, _fp64_g);
  }
  var _v10: f32;
  if (_guard0) {
    _v10 = (_v8.y + _v9.y);
  }
  var _v11: f32;
  if (_guard0) {
    _v11 = ((_v9.x + _v10) * _v5);
  }
  var _v12: vec2<f32>;
  if (_guard0) {
    _v12 = (df64_quickTwoSum(_v6, (_v11 + (((df64_lessPair(_v9.x, df64_twoProdInRange((_v6 * 2.0), _v11, _fp64_g), _fp64_g) + _v10) - (_v11 * _v11)) * _v5)), _fp64_g) * bitcast<f32>((_v1 + 536870912u)));
  }
  var _sel0: vec2<f32>;
  if (_cse0) {
    _sel0 = a;
  } else {
    _sel0 = select(vec2<f32>(select(_v6, a.x, (a.x > 0.0)), 0.0), _v12, ((bitcast<u32>(_v12.x) & 2147483647u) < 2139095040u));
  }
  return _sel0;
}

fn df64_v2_split(a: vec2<f32>, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = bitcast<vec2<f32>>((bitcast<vec2<u32>>(a) & vec2<u32>(4294963200u)));
  let _v1 = ((a * _fp64_g) - _v0);
  return DF64Vec2(_v0, _v1);
}

fn df64_v2_twoProdInRange(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = (a * b);
  let _v1 = df64_v2_split(a, _fp64_g).lo;
  let _v2 = df64_v2_split(b, _fp64_g).lo;
  let _v3 = (a - _v1);
  let _v4 = (b - _v2);
  let _v5 = (((((_v3 * _v4) - _v0) + (_v3 * _v2)) + (_v1 * _v4)) + (_v1 * _v2));
  return DF64Vec2(_v0, _v5);
}

fn df64_v2_dot(a: DF64Vec2, b: DF64Vec2, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_v2_twoProdInRange(a.hi, b.hi, _fp64_g);
  let _v1 = ((_v0.lo + (((a.hi * b.lo) + (a.lo * b.hi)) * _fp64_g)) * _fp64_g);
  let _v2 = df64_twoSum(_v0.hi.x, _v0.hi.y, _fp64_g);
  let _v3 = (_v1.x + (_v2.y + _v1.y));
  let _v4 = df64_twoSum(_v2.x, _v3, _fp64_g);
  return select(vec2<f32>((_v2.x * 2.0), 0.0), _v4, ((bitcast<u32>(_v4.x) & 2147483647u) < 2139095040u));
}

fn df64_v2_length(a: DF64Vec2, _fp64_g: f32) -> vec2<f32> {
  let _v0 = max(min((bitcast<u32>(max(abs(a.hi.x), abs(a.hi.y))) & 2139095040u), 2122317824u), 8388608u);
  let _v1 = (2130706432u - _v0);
  let _v2 = bitcast<f32>(_v1);
  let _v3 = bitcast<f32>(_v0);
  let _v4 = DF64Vec2((a.hi * _v2), (a.lo * _v2));
  let _v5 = (df64_sqrt(df64_v2_dot(_v4, _v4, _fp64_g), _fp64_g) * _v3);
  return select(vec2<f32>(_v5.x, 0.0), _v5, ((bitcast<u32>(_v5.x) & 2147483647u) < 2139095040u));
}

fn df64_v2_of11(p0: vec2<f32>, p1: vec2<f32>) -> DF64Vec2 {
  return DF64Vec2(vec2<f32>(p0.x, p1.x), vec2<f32>(p0.y, p1.y));
}

fn df64_v2_twoSum(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = (a + b);
  let _v1 = (((_v0 * _fp64_g) - a) * _fp64_g);
  let _v2 = (((a - ((_v0 - _v1) * _fp64_g)) * _fp64_g) + (b - _v1));
  return DF64Vec2(_v0, _v2);
}

fn df64_v2_quickTwoSum(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = ((a + b) * _fp64_g);
  let _v1 = (b - ((_v0 - a) * _fp64_g));
  return DF64Vec2(_v0, _v1);
}

fn df64_v2_addInRange(a: DF64Vec2, b: DF64Vec2, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = df64_v2_twoSum(a.hi, b.hi, _fp64_g);
  let _v1 = df64_v2_twoSum(a.lo, b.lo, _fp64_g);
  let _v2 = df64_v2_quickTwoSum(_v0.hi, (_v0.lo + _v1.hi), _fp64_g);
  return df64_v2_quickTwoSum(_v2.hi, (_v2.lo + _v1.lo), _fp64_g);
}

fn df64_v2_settle(a: DF64Vec2, _fp64_g: f32) -> DF64Vec2 {
  let _cse0 = vec2<f32>(bitcast<f32>(bitcast<u32>(0.0)));
  let _v0 = df64_v2_addInRange(a, DF64Vec2(_cse0, _cse0), _fp64_g);
  let _v1 = ((bitcast<vec2<u32>>(_v0.hi) & vec2<u32>(2147483647u)) < vec2<u32>(2139095040u));
  return DF64Vec2(select(a.hi, _v0.hi, _v1), select(vec2<f32>(0.0), _v0.lo, _v1));
}

fn df64_v2_add(a: DF64Vec2, b: DF64Vec2, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = df64_v2_addInRange(a, b, _fp64_g);
  let _v1 = ((bitcast<vec2<u32>>(_v0.hi) & vec2<u32>(2147483647u)) < vec2<u32>(2139095040u));
  return DF64Vec2(select(((a.hi + b.hi) * 1.0000001192092896), _v0.hi, _v1), select(vec2<f32>(0.0), _v0.lo, _v1));
}

fn df64_v2_sub(a: DF64Vec2, b: DF64Vec2, _fp64_g: f32) -> DF64Vec2 {
  return df64_v2_add(a, DF64Vec2((-b.hi), (-b.lo)), _fp64_g);
}
