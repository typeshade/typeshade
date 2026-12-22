struct Uniforms {
  resolution: vec2<f32>,
  base: vec2<f32>,
  fp64: f32,
}

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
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
fn fs_sweep(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _v0 = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let _v1 = (_v0 - select(1.0, 0.0, _cse0));
  let _v2 = (_cse0 || (u.fp64 < 0.5));
  let _gv0 = (_v1 * 25.132741228718345);
  let _v3 = df64_add(u.base, vec2<f32>(_gv0, 0.0), _fp64_g);
  let _cse1 = bitcast<f32>(bitcast<u32>(0.0));
  let _v4 = df64_narrow(df64_sin(df64_add(_v3, vec2<f32>(_cse1, _cse1), _fp64_g), _fp64_g));
  let _v5 = sin((df64_narrow(u.base) + _gv0));
  let _v6 = select(_v4, _v5, _v2);
  let _v7 = ((vo.uv.y - 0.5) * 2.0);
  let _v8 = (2.0 / u.resolution.y);
  let _v9 = fract((_v1 * 10.0));
  let _v10 = fract(((_v7 + 1.0) * 4.0));
  let _v11 = min(_v9, (1.0 - _v9));
  let _v12 = min(_v10, (1.0 - _v10));
  let _v13 = (30.0 / u.resolution.x);
  let _v14 = (20.0 / u.resolution.y);
  let _v15 = ((1.0 - _smoothstep_f32(0.0, _v13, _v11)) + (1.0 - _smoothstep_f32(0.0, _v14, _v12)));
  let _v16 = mix(vec3<f32>(0.96, 0.94, 0.88), vec3<f32>(0.72, 0.78, 0.86), (min(_v15, 1.0) * 0.45));
  let _v17 = step(_v7, _v6);
  let _v18 = mix(_v16, vec3<f32>(0.62, 0.74, 0.9), (_v17 * 0.4));
  let _v19 = (1.0 - _smoothstep_f32((_v8 * 1.2), (_v8 * 3.0), abs((_v6 - _v7))));
  let _v20 = mix(_v18, vec3<f32>(0.13, 0.16, 0.3), (_v19 * 0.85));
  let _lc0 = (_v8 * 1.5);
  let _v21 = min(_smoothstep_f32(0.0, _lc0, abs(_v7)), _smoothstep_f32(0.0, _lc0, (abs((_v1 - 0.5)) * 2.0)));
  let _v22 = mix(vec3<f32>(0.35, 0.33, 0.3), _v20, _v21);
  return vec4<f32>(_v22, 1.0);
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

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
}

fn df64_nint(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor((a.x + 0.5));
  let _v1 = select(_v0, (_v0 - 1.0), ((abs((_v0 - a.x)) == 0.5) && (a.y < 0.0)));
  var _sel0: vec2<f32>;
  if ((_v0 == a.x)) {
    _sel0 = df64_quickTwoSum(_v0, floor((a.y + 0.5)), _fp64_g);
  } else {
    _sel0 = vec2<f32>(_v1, 0.0);
  }
  return _sel0;
}

fn df64_sin_taylor(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (-df64_mul(a, a, _fp64_g));
  let _v1 = df64_mul(a, _v0, _fp64_g);
  let _v2 = df64_add(a, df64_mul(_v1, vec2<f32>(0.1666666716337204, -4.967053879312289e-9), _fp64_g), _fp64_g);
  let _v3 = df64_mul(_v1, _v0, _fp64_g);
  return df64_add(_v2, df64_mul(_v3, vec2<f32>(0.008333333767950535, -4.34617203337595e-10), _fp64_g), _fp64_g);
}

fn df64_cos_taylor(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (-df64_mul(a, a, _fp64_g));
  let _v1 = df64_add(vec2<f32>(1.0, 0.0), df64_mul(_v0, vec2<f32>(0.5, 0.0), _fp64_g), _fp64_g);
  let _v2 = df64_mul(_v0, _v0, _fp64_g);
  let _v3 = df64_add(_v1, df64_mul(_v2, vec2<f32>(0.0416666679084301, -1.2417634698280722e-9), _fp64_g), _fp64_g);
  let _v4 = df64_mul(_v2, _v0, _fp64_g);
  return df64_add(_v3, df64_mul(_v4, vec2<f32>(0.0013888889225199819, -3.3631094437103215e-11), _fp64_g), _fp64_g);
}

fn df64_sin(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _cse0 = vec2<f32>(6.2831854820251465, -1.7484555314695172e-7);
  let _v0 = df64_nint(df64_div(a, _cse0, _fp64_g), _fp64_g);
  let _v1 = df64_sub(a, df64_mul(_cse0, _v0, _fp64_g), _fp64_g);
  let _v2 = floor(((_v1.x / 1.5707963705062866) + 0.5));
  let _v3 = df64_sub(_v1, df64_mul(vec2<f32>(1.5707963705062866, -4.371138828673793e-8), vec2<f32>(_v2, 0.0), _fp64_g), _fp64_g);
  let _v4 = floor(((_v3.x / 0.19634954631328583) + 0.5));
  let _v5 = df64_sub(_v3, df64_mul(vec2<f32>(0.19634954631328583, -5.463923535842241e-9), vec2<f32>(_v4, 0.0), _fp64_g), _fp64_g);
  let _v6 = df64_sin_taylor(_v5, _fp64_g);
  let _v7 = df64_cos_taylor(_v5, _fp64_g);
  let _v8 = abs(_v4);
  var _sel1: vec2<f32>;
  let _cse1 = vec2<f32>(0.7071067690849304, 1.2101617485882343e-8);
  let _gv0 = (_v8 == 1.0);
  if (_gv0) {
    _sel1 = vec2<f32>(0.9807852506637573, 2.9739473106360492e-8);
  } else {
    _sel1 = select(select(select(vec2<f32>(1.0, 0.0), _cse1, (_v8 == 4.0)), vec2<f32>(0.8314695954322815, 1.687026340846387e-8), (_v8 == 3.0)), vec2<f32>(0.9238795042037964, 2.830748968563057e-8), (_v8 == 2.0));
  }
  let _v9 = _sel1;
  var _sel2: vec2<f32>;
  if (_gv0) {
    _sel2 = vec2<f32>(0.19509032368659973, -1.6704715388726754e-9);
  } else {
    _sel2 = select(select(select(vec2<f32>(0.0, 0.0), _cse1, (_v8 == 4.0)), vec2<f32>(0.5555702447891235, -1.1769521357507529e-8), (_v8 == 3.0)), vec2<f32>(0.3826834261417389, 6.2233507236442165e-9), (_v8 == 2.0));
  }
  let _v10 = _sel2;
  let _v11 = select((-_v10), _v10, (_v4 >= 0.0));
  let _v12 = df64_add(df64_mul(_v9, _v6, _fp64_g), df64_mul(_v11, _v7, _fp64_g), _fp64_g);
  let _v13 = df64_sub(df64_mul(_v9, _v7, _fp64_g), df64_mul(_v11, _v6, _fp64_g), _fp64_g);
  return select(select(select((-_v12), (-_v13), (_v2 == -1.0)), _v13, (_v2 == 1.0)), _v12, (_v2 == 0.0));
}
