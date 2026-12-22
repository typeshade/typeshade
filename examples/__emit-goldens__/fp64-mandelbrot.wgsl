struct Uniforms {
  @align(16) center: DF64Vec2,
  resolution: vec2<f32>,
  zoom_exp: f32,
  fp64: f32,
  max_iter: f32,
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

fn escape_f32(cx: f32, cy: f32, iters: u32) -> vec2<f32> {
  var _v0: f32 = 0.0;
  var _v1: f32 = 0.0;
  var _v2: f32 = 0.0;
  var _v3: f32 = 0.0;
  var _v4: f32 = 0.0;
  var _v5: f32 = 0.0;
  for (var _v6: u32 = 0u; (_v6 < iters); _v6 = (_v6 + 1u)) {
    if ((_v4 > 16.0)) {
      break;
    }
    let _v7 = ((_v2 - _v3) + cx);
    _v1 = (((_v0 * _v1) * 2.0) + cy);
    _v0 = _v7;
    _v5 = (_v5 + 1.0);
    _v2 = (_v0 * _v0);
    _v3 = (_v1 * _v1);
    _v4 = (_v2 + _v3);
  }
  return vec2<f32>(_v5, _v4);
}

fn escape_f64(cx: vec2<f32>, cy: vec2<f32>, iters: u32) -> vec2<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _cse0 = vec2<f32>(0.0, 0.0);
  var _v0: vec2<f32> = _cse0;
  var _v1: vec2<f32> = _cse0;
  var _v2: f32 = 0.0;
  var _v3: f32 = 0.0;
  for (var _v4: u32 = 0u; (_v4 < iters); _v4 = (_v4 + 1u)) {
    if ((_v2 > 16.0)) {
      break;
    }
    let _v5 = df64_add(df64_sub(df64_sqr(_v0, _fp64_g), df64_sqr(_v1, _fp64_g), _fp64_g), cx, _fp64_g);
    _v1 = df64_add((df64_mul(_v0, _v1, _fp64_g) * 2.0), cy, _fp64_g);
    _v0 = _v5;
    _v3 = (_v3 + 1.0);
    let _v6 = df64_narrow(_v0);
    let _v7 = df64_narrow(_v1);
    _v2 = ((_v6 * _v6) + (_v7 * _v7));
  }
  return vec2<f32>(_v3, _v2);
}

@vertex
fn vs_full(@builtin(vertex_index) idx: u32) -> VsOut {
  var _av0: vec2<f32> = vec2<f32>(-1.0, -1.0);
  if ((idx == 1u)) {
    _av0 = vec2<f32>(3.0, -1.0);
  } else if ((idx == 2u)) {
    _av0 = vec2<f32>(-1.0, 3.0);
  }
  return VsOut(vec4<f32>(_av0, 0.0, 1.0), vec2<f32>(((_av0.x + 1.0) * 0.5), ((_av0.y + 1.0) * 0.5)));
}

@fragment
fn fs_mandel(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _v0 = pow(10.0, (-u.zoom_exp));
  let _v1 = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let _v2 = (_v1 - select(1.0, 0.0, _cse0));
  let _v3 = ((_v2 - 0.5) * _v0);
  let _v4 = (((vo.uv.y - 0.5) * _v0) * ((u.resolution.y / u.resolution.x) * 2.0));
  let _v5 = u32(u.max_iter);
  var _v6: vec2<f32> = vec2<f32>(0.0, 0.0);
  let _cse1 = vec2<f32>(u.center.hi.x, u.center.lo.x);
  let _cse2 = vec2<f32>(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    let _v7 = (df64_narrow(_cse1) + _v3);
    let _v8 = (df64_narrow(_cse2) + _v4);
    _v6 = escape_f32(_v7, _v8, _v5);
  } else {
    let _v9 = df64_add(_cse1, vec2<f32>(_v3, 0.0), _fp64_g);
    let _v10 = df64_add(_cse2, vec2<f32>(_v4, 0.0), _fp64_g);
    _v6 = escape_f64(_v9, _v10, _v5);
  }
  let _v11 = _v6.x;
  let _v12 = _v6.y;
  let _v13 = ((_v11 - log2(max(log2(max(_v12, 1.0001)), 0.0001))) + 1.0);
  let _v14 = step((u.max_iter - 0.5), _v11);
  let _v15 = (_v13 / u.max_iter);
  let _v16 = (0.82 + (cos((_v13 * 0.55)) * 0.18));
  return vec4<f32>(((mix(vec3<f32>(0.03, 0.05, 0.12), vec3<f32>(1.0, 0.83, 0.36), _v15) * _v16) * (1.0 - _v14)), 1.0);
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

fn df64_split(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = bitcast<f32>((bitcast<u32>(a) & 4294963200u));
  let _v1 = ((a * _fp64_g) - _v0);
  return vec2<f32>(_v0, _v1);
}

fn df64_twoProdInRange(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (a * b);
  let _v1 = df64_split(a, _fp64_g);
  let _v2 = df64_split(b, _fp64_g);
  let _v3 = (((((_v1.x * _v2.x) - _v0) + (_v1.x * _v2.y)) + (_v1.y * _v2.x)) + (_v1.y * _v2.y));
  return vec2<f32>(_v0, _v3);
}

fn df64_twoProd(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (abs(a) < 1.1641532182693481e-10);
  let _v1 = (abs(b) < 1.1641532182693481e-10);
  let _v2 = (select(1.0, 2.3283064365386963e-10, _v0) * select(1.0, 2.3283064365386963e-10, _v1));
  return (df64_twoProdInRange((a * select(1.0, 4294967296.0, _v0)), (b * select(1.0, 4294967296.0, _v1)), _fp64_g) * _v2);
}

fn df64_mul(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  let _v1 = df64_quickTwoSum(_v0.x, (_v0.y + (a.x * b.y)), _fp64_g);
  let _v2 = df64_quickTwoSum(_v1.x, (_v1.y + (a.y * b.x)), _fp64_g);
  return select(vec2<f32>((_v0.x * 2.0), 0.0), _v2, ((bitcast<u32>(_v2.x) & 2147483647u) < 2139095040u));
}

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
}

fn df64_twoSqrInRange(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (a * a);
  let _v1 = df64_split(a, _fp64_g);
  let _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2<f32>(_v0, _v2);
}

fn df64_twoSqr(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _cse0 = (abs(a) < 1.1641532182693481e-10);
  let _lc0 = select(1.0, 2.3283064365386963e-10, _cse0);
  let _v2 = (_lc0 * _lc0);
  return (df64_twoSqrInRange((a * select(1.0, 4294967296.0, _cse0)), _fp64_g) * _v2);
}

fn df64_sqr(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_twoSqr(a.x, _fp64_g);
  let _v1 = df64_quickTwoSum(_v0.x, (_v0.y + ((a.x * a.y) * 2.0)), _fp64_g);
  return select(vec2<f32>((_v0.x * 2.0), 0.0), _v1, ((bitcast<u32>(_v1.x) & 2147483647u) < 2139095040u));
}

fn df64_sub(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_add(a, (-b), _fp64_g);
}
