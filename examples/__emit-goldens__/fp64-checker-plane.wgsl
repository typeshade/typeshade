struct Uniforms {
  @align(16) center: DF64Vec2,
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
fn fs_checker(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _v0 = pow(10.0, (-u.zoom_exp));
  let _v1 = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let _v2 = (_v1 - select(1.0, 0.0, _cse0));
  let _v3 = ((_v2 - 0.5) * _v0);
  let _v4 = (((vo.uv.y - 0.5) * _v0) * ((u.resolution.y / u.resolution.x) * 2.0));
  let _v5 = (_cse0 || (u.fp64 < 0.5));
  let _cse1 = vec2<f32>(u.center.hi.x, u.center.lo.x);
  let _v6 = df64_add(_cse1, vec2<f32>(_v3, 0.0), _fp64_g);
  let _cse2 = vec2<f32>(u.center.hi.y, u.center.lo.y);
  let _v7 = df64_add(_cse2, vec2<f32>(_v4, 0.0), _fp64_g);
  let _v8 = df64_narrow(df64_fract((df64_add(df64_floor(_v6, _fp64_g), df64_floor(_v7, _fp64_g), _fp64_g) * 0.5), _fp64_g));
  let _cse4 = bitcast<f32>(bitcast<u32>(0.0));
  let _cse3 = vec2<f32>(_cse4, _cse4);
  let _v9 = df64_narrow(df64_fract(df64_add(_v6, _cse3, _fp64_g), _fp64_g));
  let _v10 = df64_narrow(df64_fract(df64_add(_v7, _cse3, _fp64_g), _fp64_g));
  let _v11 = (df64_narrow(_cse1) + _v3);
  let _v12 = (df64_narrow(_cse2) + _v4);
  let _v13 = fract(((floor(_v11) + floor(_v12)) * 0.5));
  let _v14 = fract(_v11);
  let _v15 = fract(_v12);
  let _v16 = select(_v8, _v13, _v5);
  let _v17 = select(_v9, _v14, _v5);
  let _v18 = select(_v10, _v15, _v5);
  let _v19 = step(0.25, _v16);
  let _v20 = min(min(_v17, (1.0 - _v17)), min(_v18, (1.0 - _v18)));
  let _v21 = (_v0 / (u.resolution.x * 0.5));
  let _v22 = _smoothstep_f32(0.0, ((_v21 * 1.5) + 1e-9), _v20);
  return vec4<f32>((mix(vec3<f32>(0.93, 0.9, 0.82), vec3<f32>(0.23, 0.29, 0.36), _v19) * mix(0.35, 1.0, _v22)), 1.0);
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

fn df64_sub(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_add(a, (-b), _fp64_g);
}

fn df64_floor(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  var _sel0: vec2<f32>;
  let _lc0 = (bitcast<u32>(_v0) & 2147483647u);
  if ((max(_lc0, _lc0) < 2139095040u)) {
    _sel0 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel0 = vec2<f32>(_v0, 0.0);
  }
  return select(vec2<f32>(_v0, 0.0), _sel0, (_v0 == a.x));
}

fn df64_fract(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  return df64_sub(a, df64_floor(a, _fp64_g), _fp64_g);
}

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
}
