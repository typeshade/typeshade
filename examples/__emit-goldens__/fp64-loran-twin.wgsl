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
  let x = ((f32((vi & 1u)) * 4.0) - 1.0);
  let y = ((f32((vi >> 1u)) * 4.0) - 1.0);
  return VsOut(vec4<f32>(x, y, 0.0, 1.0), vec2<f32>(((x * 0.5) + 0.5), ((y * 0.5) + 0.5)));
}

@fragment
fn fs_loran(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let span = pow(10.0, (-u.zoom_exp));
  let half = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let sx = (half - select(1.0, 0.0, _cse0));
  let dx = ((sx - 0.5) * span);
  let dy = (((vo.uv.y - 0.5) * span) * ((u.resolution.y / u.resolution.x) * 2.0));
  let isF32 = (_cse0 || (u.fp64 < 0.5));
  let _cse1 = vec2<f32>(u.center.hi.x, u.center.lo.x);
  let _cse2 = vec2<f32>(u.center.hi.y, u.center.lo.y);
  let _lc0 = df64_add(_cse1, vec2<f32>(dx, 0.0), _fp64_g);
  let _lc1 = df64_add(_cse2, vec2<f32>(dy, 0.0), _fp64_g);
  let pos = DF64Vec2(vec2<f32>(_lc0.x, _lc1.x), vec2<f32>(_lc0.y, _lc1.y));
  let _cse5 = bitcast<f32>(bitcast<u32>(0.0));
  let _cse4 = vec2<f32>(_cse5, _cse5);
  let _lc2 = vec2<f32>(_cse5);
  let _cse3 = DF64Vec2(_lc2, _lc2);
  let _gv0 = df64_v2_add(pos, _cse3, _fp64_g);
  let d1 = df64_v2_length(df64_v2_sub(_gv0, df64_v2_add(u.st_a, _cse3, _fp64_g), _fp64_g), _fp64_g);
  let d2 = df64_v2_length(df64_v2_sub(_gv0, df64_v2_add(u.st_b, _cse3, _fp64_g), _fp64_g), _fp64_g);
  let th64 = df64_narrow(df64_fract((df64_sub(df64_add(d1, _cse4, _fp64_g), df64_add(d2, _cse4, _fp64_g), _fp64_g) * 0.25), _fp64_g));
  let te64 = df64_narrow(df64_fract((df64_add(d1, d2, _fp64_g) * 0.0625), _fp64_g));
  let pos32 = vec2<f32>((df64_narrow(_cse1) + dx), (df64_narrow(_cse2) + dy));
  let d1f = length((pos32 - vec2<f32>(df64_narrow(vec2<f32>(u.st_a.hi.x, u.st_a.lo.x)), df64_narrow(vec2<f32>(u.st_a.hi.y, u.st_a.lo.y)))));
  let d2f = length((pos32 - vec2<f32>(df64_narrow(vec2<f32>(u.st_b.hi.x, u.st_b.lo.x)), df64_narrow(vec2<f32>(u.st_b.hi.y, u.st_b.lo.y)))));
  let th32 = fract(((d1f - d2f) * 0.25));
  let te32 = fract(((d1f + d2f) * 0.0625));
  let th = select(th64, th32, isF32);
  let te = select(te64, te32, isF32);
  let dh = min(th, (1.0 - th));
  let de = min(te, (1.0 - te));
  let aaH = ((fwidth(dh) * 1.2) + 0.0001);
  let aaE = ((fwidth(de) * 1.2) + 0.0001);
  let lineH = (1.0 - _smoothstep_f32(0.0, aaH, dh));
  let lineE = (1.0 - _smoothstep_f32(0.0, aaE, de));
  let sea = mix(vec3<f32>(0.02, 0.07, 0.13), vec3<f32>(0.04, 0.12, 0.2), vo.uv.y);
  let rgb = (((sea + (vec3<f32>(0.0, 0.06, 0.08) * th)) + (vec3<f32>(0.25, 0.95, 0.95) * (lineH * 0.9))) + (vec3<f32>(0.95, 0.7, 0.25) * (lineE * 0.35)));
  return vec4<f32>(rgb, 1.0);
}

fn df64_rootScale(a: f32) -> f32 {
  return select(select(1.0, 18446744073709552000.0, (a < 2.3283064365386963e-10)), 2.3283064365386963e-10, (a > 7.922816251426434e+28));
}

fn df64_lengthScale(largest: f32) -> f32 {
  return select(select(1.0, 7.737125245533627e+25, (largest < 9.094947017729282e-13)), 1.3552527156068805e-20, (largest > 4611686018427388000.0));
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

fn df64_twoSqr(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (abs(a) < 1.1641532182693481e-10);
  let _v1 = (a * select(1.0, 4294967296.0, _v0));
  let _v2 = (_v1 * _v1);
  let _v3 = df64_split(_v1, _fp64_g);
  let _v4 = (((((_v3.x * _v3.x) - _v2) * _fp64_g) + (((_v3.x * _v3.y) * 2.0) * _fp64_g)) + ((_v3.y * _v3.y) * _fp64_g));
  return (vec2<f32>(_v2, _v4) * select(1.0, 5.421010862427522e-20, _v0));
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

fn df64_sqr(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  var _v0: vec2<f32> = df64_twoSqr(a.x, _fp64_g);
  let _v1 = _v0.x;
  _v0.y = (_v0.y + ((a.x * a.y) * 2.0));
  let _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return select(vec2<f32>((_v1 * 2.0), 0.0), _v2, (max((bitcast<u32>(_v1) & 2147483647u), (bitcast<u32>(_v2.x) & 2147483647u)) < 2139095040u));
}

fn df64_sqrt(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _cse1 = (a.x == 0.0);
  let _guard0 = (_cse1 == false);
  var _v0: f32;
  if (_guard0) {
    _v0 = df64_rootScale(a.x);
  }
  var _v1: vec2<f32>;
  if (_guard0) {
    _v1 = (a * _v0);
  }
  var _v2: f32;
  if (_guard0) {
    _v2 = (_fp64_g / sqrt(_v1.x));
  }
  var _v3: f32;
  if (_guard0) {
    _v3 = (_v1.x * _v2);
  }
  var _v4: vec2<f32>;
  if (_guard0) {
    _v4 = (df64_twoSqr(_v3, _fp64_g) * _fp64_g);
  }
  var _v5: f32;
  if (_guard0) {
    _v5 = df64_addInRange(_v1, (-_v4), _fp64_g).x;
  }
  var _v6: vec2<f32>;
  if (_guard0) {
    _v6 = df64_twoProd((_v2 * 0.5), _v5, _fp64_g);
  }
  var _v7: vec2<f32>;
  if (_guard0) {
    _v7 = (df64_addInRange(vec2<f32>(_v3, 0.0), _v6, _fp64_g) * select(select(1.0, 2.3283064365386963e-10, (_v0 > 1.0)), 65536.0, (_v0 < 1.0)));
  }
  var _sel0: vec2<f32>;
  if (_cse1) {
    _sel0 = vec2<f32>(0.0, 0.0);
  } else {
    let _cse0 = (bitcast<u32>(a.x) & 2147483647u);
    _sel0 = select(vec2<f32>(a.x, 0.0), _v7, (max(_cse0, _cse0) < 2139095040u));
  }
  return _sel0;
}

fn df64_floor(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  var _sel1: vec2<f32>;
  let _lc0 = (bitcast<u32>(_v0) & 2147483647u);
  if ((max(_lc0, _lc0) < 2139095040u)) {
    _sel1 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel1 = vec2<f32>(_v0, 0.0);
  }
  return select(vec2<f32>(_v0, 0.0), _sel1, (_v0 == a.x));
}

fn df64_fract(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_sub(a, df64_floor(a, _fp64_g), _fp64_g);
}

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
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

fn df64_v2_add(a: DF64Vec2, b: DF64Vec2, _fp64_g: f32) -> DF64Vec2 {
  let _v0 = df64_v2_twoSum(a.hi, b.hi, _fp64_g);
  let _v1 = df64_v2_twoSum(a.lo, b.lo, _fp64_g);
  let _v2 = (_v0.lo + _v1.hi);
  let _v3 = df64_v2_quickTwoSum(_v0.hi, _v2, _fp64_g);
  let _v4 = (_v3.lo + _v1.lo);
  let _v5 = df64_v2_quickTwoSum(_v3.hi, _v4, _fp64_g);
  let _cse0 = vec2<u32>(2147483647u);
  let _v6 = (max((bitcast<vec2<u32>>(_v0.hi) & _cse0), (bitcast<vec2<u32>>(_v5.hi) & _cse0)) < vec2<u32>(2139095040u));
  return DF64Vec2(select((_v0.hi * 2.0), _v5.hi, _v6), select(vec2<f32>(0.0), _v5.lo, _v6));
}

fn df64_v2_sub(a: DF64Vec2, b: DF64Vec2, _fp64_g: f32) -> DF64Vec2 {
  return df64_v2_add(a, DF64Vec2((-b.hi), (-b.lo)), _fp64_g);
}

fn df64_v2_length(a: DF64Vec2, _fp64_g: f32) -> vec2<f32> {
  let _v0 = vec2<f32>(a.hi.x, a.lo.x);
  let _v1 = vec2<f32>(a.hi.y, a.lo.y);
  let _v2 = df64_lengthScale(max(abs(a.hi.x), abs(a.hi.y)));
  let _v3 = (_v0 * _v2);
  let _v4 = (_v1 * _v2);
  let _v5 = df64_sqrt(df64_add(df64_sqr(_v3, _fp64_g), df64_sqr(_v4, _fp64_g), _fp64_g), _fp64_g);
  return (_v5 * select(select(1.0, 1.2924697071141057e-26, (_v2 > 1.0)), 73786976294838210000.0, (_v2 < 1.0)));
}
