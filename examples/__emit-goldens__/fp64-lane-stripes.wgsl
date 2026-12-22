struct Uniforms {
  origin: vec2<f32>,
  span: f32,
}

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

struct DF64Vec3 {
  hi: vec3<f32>,
  lo: vec3<f32>,
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var _fp64: texture_2d<f32>;

@vertex
fn vs(@builtin(vertex_index) idx: u32) -> VsOut {
  let x = ((f32((idx & 1u)) * 4.0) - 1.0);
  let y = ((f32((idx >> 1u)) * 4.0) - 1.0);
  return VsOut(vec4<f32>(x, y, 0.0, 1.0), vec2<f32>(((x * 0.5) + 0.5), ((y * 0.5) + 0.5)));
}

@fragment
fn fs(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let origin = df64_mul(u.origin, vec2<f32>(2.5, 0.0), _fp64_g);
  let offset = (u.span * (vo.uv.x - 0.5));
  let _gv0 = df64_add(origin, vec2<f32>(offset, 0.0), _fp64_g);
  let _i0_stripe = vec2<f32>(0.125, 0.0);
  let _cse1 = bitcast<f32>(bitcast<u32>(0.0));
  let _cse0 = vec2<f32>(_cse1, _cse1);
  let _i0ret = df64_fract(df64_div(df64_add(_gv0, _cse0, _fp64_g), df64_add(_i0_stripe, _cse0, _fp64_g), _fp64_g), _fp64_g);
  let _lc1 = df64_round(df64_add(origin, _cse0, _fp64_g), _fp64_g);
  let _gv1 = df64_narrow(vec2<f32>(_i0ret.x, _i0ret.y));
  let narrowed = vec3<f32>(0.0, df64_narrow(vec2<f32>(_lc1.x, _lc1.y)), 0.0);
  let flat = fract((df64_narrow(_gv0) * 8.0));
  let _sel0 = select(_gv1, flat, (vo.uv.x < 0.5));
  let drift = abs((_gv1 - flat));
  return vec4<f32>(_sel0, drift, fract((narrowed.y * 0.5)), 1.0);
}

fn df64_quotientScale(a: f32, b: f32) -> vec3<f32> {
  let _v0 = abs(a);
  let _v1 = abs(b);
  let _v2 = select(select(1.0, 18446744073709552000.0, (max(_v0, _v1) < 1.0)), 2.3283064365386963e-10, (max(_v0, _v1) > 7.922816251426434e+28));
  let _v3 = (_v0 < _v1);
  return vec3<f32>(select((_v2 * 0.5), _v2, _v3), _v2, select(2.0, 1.0, _v3));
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

fn df64_split(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = bitcast<f32>((bitcast<u32>(a) & 4294963200u));
  let _v1 = ((a * _fp64_g) - _v0);
  return vec2<f32>(_v0, _v1);
}

fn df64_twoProd(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (abs(a) < 1.1641532182693481e-10);
  let _v1 = (abs(b) < 1.1641532182693481e-10);
  let _v2 = (a * select(1.0, 4294967296.0, _v0));
  let _v3 = (b * select(1.0, 4294967296.0, _v1));
  let _v4 = (_v2 * _v3);
  let _v5 = df64_split(_v2, _fp64_g);
  let _v6 = df64_split(_v3, _fp64_g);
  let _v7 = (((((_v5.x * _v6.x) - _v4) + (_v5.x * _v6.y)) + (_v5.y * _v6.x)) + (_v5.y * _v6.y));
  let _v8 = (select(1.0, 2.3283064365386963e-10, _v0) * select(1.0, 2.3283064365386963e-10, _v1));
  return (vec2<f32>(_v4, _v7) * _v8);
}

fn df64_add(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  var _v0: vec2<f32> = df64_twoSum(a.x, b.x, _fp64_g);
  let _v1 = _v0.x;
  let _v2 = df64_twoSum(a.y, b.y, _fp64_g);
  _v0.y = (_v0.y + _v2.x);
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + _v2.y);
  let _v3 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return select(vec2<f32>((_v1 * 2.0), 0.0), _v3, (max((bitcast<u32>(_v1) & 2147483647u), (bitcast<u32>(_v3.x) & 2147483647u)) < 2139095040u));
}

fn df64_addInRange(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  var _v0: vec2<f32> = df64_twoSum(a.x, b.x, _fp64_g);
  let _v2 = df64_twoSum(a.y, b.y, _fp64_g);
  _v0.y = (_v0.y + _v2.x);
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + _v2.y);
  let _v3 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return _v3;
}

fn df64_sub(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_add(a, (-b), _fp64_g);
}

fn df64_mul(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  var _v0: vec2<f32> = df64_twoProd(a.x, b.x, _fp64_g);
  let _v1 = _v0.x;
  _v0.y = (_v0.y + (a.x * b.y));
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + (a.y * b.x));
  let _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return select(vec2<f32>((_v1 * 2.0), 0.0), _v2, (max((bitcast<u32>(_v1) & 2147483647u), (bitcast<u32>(_v2.x) & 2147483647u)) < 2139095040u));
}

fn df64_mulInRange(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  var _v0: vec2<f32> = df64_twoProd(a.x, b.x, _fp64_g);
  _v0.y = (_v0.y + (a.x * b.y));
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + (a.y * b.x));
  let _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return _v2;
}

fn df64_div(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_quotientScale(a.x, b.x);
  let _v1 = (a * _v0.x);
  let _v2 = (b * _v0.y);
  let _v3 = (_fp64_g / _v2.x);
  let _v4 = (_v1 * _v3);
  let _v5 = df64_addInRange(_v1, (-df64_mulInRange(_v2, _v4, _fp64_g)), _fp64_g).x;
  let _v6 = df64_twoProd(_v3, _v5, _fp64_g);
  let _v7 = df64_addInRange(_v4, _v6, _fp64_g);
  let _v8 = (select(vec2<f32>(_v4.x, 0.0), _v7, (max((bitcast<u32>(_v5) & 2147483647u), (bitcast<u32>(_v4.x) & 2147483647u)) < 2139095040u)) * _v0.z);
  return select(vec2<f32>(_v8.x, 0.0), _v8, ((bitcast<u32>(_v8.x) & 2147483647u) < 2139095040u));
}

fn df64_gt(a: vec2<f32>, b: vec2<f32>) -> bool {
  return ((a.x > b.x) || ((a.x == b.x) && (a.y > b.y)));
}

fn df64_eq(a: vec2<f32>, b: vec2<f32>) -> bool {
  return ((a.x == b.x) && (a.y == b.y));
}

fn df64_floor(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  var _sel1: vec2<f32>;
  if (((bitcast<u32>(_v0) & 2147483647u) < 2139095040u)) {
    _sel1 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel1 = vec2<f32>(_v0, 0.0);
  }
  return select(vec2<f32>(_v0, 0.0), _sel1, (_v0 == a.x));
}

fn df64_fract(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_sub(a, df64_floor(a, _fp64_g), _fp64_g);
}

fn df64_round(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_floor(a, _fp64_g);
  let _v1 = df64_sub(a, _v0, _fp64_g);
  let _v2 = (((_v0.x - (floor((_v0.x * 0.5)) * 2.0)) + (_v0.y - (floor((_v0.y * 0.5)) * 2.0))) == 1.0);
  var _sel2: vec2<f32>;
  let _cse0 = vec2<f32>(0.5, 0.0);
  if ((df64_gt(_v1, _cse0) || (df64_eq(_v1, _cse0) && _v2))) {
    _sel2 = df64_add(_v0, vec2<f32>(1.0, 0.0), _fp64_g);
  } else {
    _sel2 = _v0;
  }
  return _sel2;
}

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
}
