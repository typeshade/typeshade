struct Uniforms {
  time: f32,
  resolution: vec2<f32>,
  epoch: vec2<f32>,
  speed: f32,
  fp64: f32,
}

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@group(0) @binding(0) var<uniform> U: Uniforms;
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
fn fs_clock(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _v0 = df64_narrow(df64_fract(df64_mul(df64_add(U.epoch, vec2<f32>(U.time, 0.0), _fp64_g), vec2<f32>(U.speed, 0.0), _fp64_g), _fp64_g));
  let _v1 = fract(((df64_narrow(U.epoch) + U.time) * U.speed));
  let _cse0 = (vo.uv.x < 0.5);
  let _v2 = (_cse0 || (U.fp64 < 0.5));
  let _v3 = select(_v0, _v1, _v2);
  let _v4 = (vo.uv.x * 2.0);
  let _v5 = (_v4 - select(1.0, 0.0, _cse0));
  let _cse2 = ((U.resolution.x * 0.5) / U.resolution.y);
  let _cse3 = ((vo.uv.y * 2.0) - 1.0);
  let _gv0 = (((_v5 * 2.0) - 1.0) * _cse2);
  let _v6 = vec2<f32>(_gv0, _cse3);
  let _v7 = length(_v6);
  let _v8 = fract((0.25 - (atan2(_cse3, _gv0) / 6.283185307179586)));
  let _v9 = (2.0 / U.resolution.y);
  let _v10 = (1.0 - _smoothstep_f32((_v9 * 1.5), (_v9 * 3.0), (abs((_v7 - 0.82)) - 0.012)));
  let _v11 = ((-abs((fract((_v8 * 12.0)) - 0.5))) + 0.5);
  let _v12 = (((1.0 - smoothstep(0.0, 0.035, _v11)) * smoothstep(0.62, 0.66, _v7)) * (1.0 - smoothstep(0.78, 0.8, _v7)));
  let _v13 = fract(((_v3 - _v8) + 1.0));
  let _v14 = (((1.0 - smoothstep(0.0, 0.006, min(_v13, (1.0 - _v13)))) * step(_v7, 0.6)) * smoothstep(0.05, 0.1, _v7));
  let _v15 = ((exp((_v13 * -5.0)) * 0.35) * step(_v7, 0.58));
  let _v16 = (1.0 - _smoothstep_f32((_v9 * 2.0), (_v9 * 5.0), _v7));
  let _v17 = mix(vec3<f32>(0.03, 0.045, 0.08), vec3<f32>(0.05, 0.075, 0.12), _v7);
  return vec4<f32>((((((_v17 + (vec3<f32>(0.85, 0.9, 1.0) * (_v10 * 0.35))) + (vec3<f32>(0.8, 0.85, 0.95) * (_v12 * 0.5))) + (vec3<f32>(1.0, 0.72, 0.2) * _v14)) + (vec3<f32>(1.0, 0.6, 0.15) * _v15)) + (vec3<f32>(1.0, 0.85, 0.5) * _v16)), 1.0);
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
