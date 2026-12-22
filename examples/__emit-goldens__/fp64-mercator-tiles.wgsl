struct Uniforms {
  @align(16) center: DF64Vec2,
  resolution: vec2<f32>,
  tile_z: f32,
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
fn fs_tiles(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _licm0 = u.tile_z;
  var _v0: f32 = 1.0;
  for (var _v1: u32 = 0u; (f32(_v1) < _licm0); _v1 = (_v1 + 1u)) {
    _v0 = (_v0 * 2.0);
  }
  let _v2 = (3.0 / _v0);
  let _v3 = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let _v4 = (_v3 - select(1.0, 0.0, _cse0));
  let _v5 = ((_v4 - 0.5) * _v2);
  let _v6 = (((vo.uv.y - 0.5) * _v2) * ((u.resolution.y / u.resolution.x) * 2.0));
  let _v7 = (_cse0 || (u.fp64 < 0.5));
  let _cse1 = vec2<f32>(u.center.hi.x, u.center.lo.x);
  let _gv0 = vec2<f32>(_v0, 0.0);
  let _v8 = df64_mul(df64_add(_cse1, vec2<f32>(_v5, 0.0), _fp64_g), _gv0, _fp64_g);
  let _cse2 = vec2<f32>(u.center.hi.y, u.center.lo.y);
  let _v9 = df64_mul(df64_add(_cse2, vec2<f32>(_v6, 0.0), _fp64_g), _gv0, _fp64_g);
  let _gv1 = df64_floor(_v8, _fp64_g);
  let _v10 = df64_narrow(_gv1);
  let _gv2 = df64_floor(_v9, _fp64_g);
  let _v11 = df64_narrow(_gv2);
  let _v12 = df64_narrow(df64_fract(_v8, _fp64_g));
  let _v13 = df64_narrow(df64_fract(_v9, _fp64_g));
  let _v14 = (df64_narrow(df64_fract((df64_add(_gv1, _gv2, _fp64_g) * 0.5), _fp64_g)) * 2.0);
  let _v15 = ((df64_narrow(_cse1) + _v5) * _v0);
  let _v16 = ((df64_narrow(_cse2) + _v6) * _v0);
  let _v17 = floor(_v15);
  let _v18 = floor(_v16);
  let _v19 = fract(_v15);
  let _v20 = fract(_v16);
  let _v21 = (fract(((_v17 + _v18) * 0.5)) * 2.0);
  let _v22 = select(_v10, _v17, _v7);
  let _v23 = select(_v11, _v18, _v7);
  let _v24 = select(_v12, _v19, _v7);
  let _v25 = select(_v13, _v20, _v7);
  let _v26 = select(_v14, _v21, _v7);
  let _v27 = fract((sin(dot(vec2<f32>(_v22, _v23), vec2<f32>(127.1, 311.7))) * 43758.5453));
  let _v28 = (mix(vec3<f32>(0.78, 0.84, 0.88), vec3<f32>(0.9, 0.87, 0.78), _v27) * mix(0.88, 1.0, _v26));
  let _v29 = mix(0.92, 1.05, ((_v24 * 0.6) + (_v25 * 0.4)));
  let _v30 = min(min(_v24, (1.0 - _v24)), min(_v25, (1.0 - _v25)));
  let _v31 = (3.0 / (u.resolution.x * 0.5));
  let _v32 = _smoothstep_f32(0.0, ((_v31 * 1.6) + 1e-9), _v30);
  let _v33 = step(_v30, (_v31 * 6.0));
  return vec4<f32>((((_v28 * _v29) * mix(0.45, 1.0, _v32)) - (vec3<f32>(0.05, 0.04, 0.02) * _v33)), 1.0);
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

fn df64_floor(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  var _sel0: vec2<f32>;
  if (((_v0 == a.x) && ((bitcast<u32>(_v0) & 2147483647u) < 2139095040u))) {
    _sel0 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel0 = vec2<f32>(_v0, 0.0);
  }
  return _sel0;
}

fn df64_fract(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  let _v1 = (_v0 == a.x);
  let _v2 = select(a.x, a.y, _v1);
  let _v3 = select(_v0, floor(a.y), _v1);
  let _v4 = df64_quickTwoSum((-_v3), _v2, _fp64_g);
  return df64_quickTwoSum(_v4.x, (_v4.y + select(a.y, (a.x - _v0), _v1)), _fp64_g);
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
