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
  let _i0ret = df64_fract(df64_div(_gv0, _i0_stripe, _fp64_g), _fp64_g);
  let p = df64_v3_of111(_gv0, df64_round(origin, _fp64_g), _i0ret);
  let narrowed = df64_v3_narrow(p);
  let flat = fract((df64_narrow(_gv0) * 8.0));
  var _sel0: f32;
  if ((vo.uv.x < 0.5)) {
    _sel0 = flat;
  } else {
    _sel0 = df64_narrow(vec2<f32>(p.hi.z, p.lo.z));
  }
  let shade = _sel0;
  let drift = abs((narrowed.z - flat));
  return vec4<f32>(shade, drift, fract((narrowed.y * 0.5)), 1.0);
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

fn df64_lessPair(a: f32, b: vec2<f32>, _fp64_g: f32) -> f32 {
  return (((a - b.x) * _fp64_g) - b.y);
}

fn df64_div(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = max(min((bitcast<u32>(a.x) & 2139095040u), 2122317824u), 8388608u);
  let _v1 = max(min((bitcast<u32>(b.x) & 2139095040u), 2122317824u), 8388608u);
  let _v2 = (2130706432u - _v1);
  let _v3 = (_v0 + _v2);
  let _v4 = ((_v3 >> 1u) & 2139095040u);
  let _v5 = (2130706432u - _v0);
  let _v6 = bitcast<f32>(_v4);
  let _v7 = bitcast<f32>((_v3 - _v4));
  let _v8 = (a * bitcast<f32>(_v5));
  let _v9 = (b * bitcast<f32>(_v2));
  let _v10 = (_fp64_g / _v9.x);
  let _v11 = df64_split(_v9.x, _fp64_g);
  let _v12 = (_v8.x * _v10);
  let _v13 = (_v12 * _v9.x);
  let _v14 = df64_split(_v12, _fp64_g);
  let _v15 = (((((_v14.x * _v11.x) - _v13) + (_v14.x * _v11.y)) + (_v14.y * _v11.x)) + (_v14.y * _v11.y));
  let _v17 = df64_twoSum(((_v8.x - _v13) * _fp64_g), (-_v15), _fp64_g);
  let _v18 = ((_v12 + ((_v17.x + (_v8.y - (_v12 * _v9.y))) * _v10)) * _fp64_g);
  let _v19 = ((_v18 - _v12) * _fp64_g);
  let _v20 = df64_twoSum(_v17.x, (_v8.y - (_v18 * _v9.y)), _fp64_g);
  let _v21 = ((((_v20.x - (_v19 * _v11.x)) * _fp64_g) - (_v19 * _v11.y)) * _fp64_g);
  let _v22 = (_v17.y + _v20.y);
  let _v23 = ((_v21 + _v22) * _v10);
  let _v24 = (_v23 * _v9.x);
  let _v25 = df64_split(_v23, _fp64_g);
  let _v26 = (((((_v25.x * _v11.x) - _v24) + (_v25.x * _v11.y)) + (_v25.y * _v11.x)) + (_v25.y * _v11.y));
  let _v27 = ((df64_quickTwoSum(_v18, (_v23 + (((df64_lessPair(_v21, vec2<f32>(_v24, _v26), _fp64_g) + _v22) - (_v23 * _v9.y)) * _v10)), _fp64_g) * _v6) * _v7);
  return select(vec2<f32>((((_v12 * 2.0) * _v6) * _v7), 0.0), _v27, ((bitcast<u32>(_v27.x) & 2147483647u) < 2139095040u));
}

fn df64_fract(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = floor(a.x);
  let _v1 = (_v0 == a.x);
  let _v2 = select(a.x, a.y, _v1);
  let _v3 = select(_v0, floor(a.y), _v1);
  let _v4 = df64_quickTwoSum((-_v3), _v2, _fp64_g);
  return df64_quickTwoSum(_v4.x, (_v4.y + select(a.y, (a.x - _v0), _v1)), _fp64_g);
}

fn df64_twoProd(a: f32, b: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = max(min((bitcast<u32>(a) & 2139095040u), 2122317824u), 8388608u);
  let _v1 = (2130706432u - _v0);
  let _v2 = bitcast<f32>(_v1);
  let _v3 = bitcast<f32>(_v0);
  let _v4 = (a * _v2);
  let _v5 = (b * _v3);
  let _v6 = df64_split(_v5, _fp64_g).y;
  let _v7 = (_v4 * _v5);
  let _v8 = df64_split(_v4, _fp64_g);
  let _v9 = (_v5 - _v6);
  let _v10 = (((((_v8.x * _v9) - _v7) + (_v8.x * _v6)) + (_v8.y * _v9)) + (_v8.y * _v6));
  return vec2<f32>(_v7, _v10);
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

fn df64_awayFromTie(whole: f32, x: f32, below: f32) -> f32 {
  return select(whole, (floor(x) + select(0.0, 1.0, (below > 0.0))), ((abs((whole - x)) == 0.5) && (below != 0.0)));
}

fn df64_round(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = round(a.x);
  var _sel1: vec2<f32>;
  if (((_v0 == a.x) && ((bitcast<u32>(_v0) & 2147483647u) < 2139095040u))) {
    _sel1 = df64_quickTwoSum(_v0, round(a.y), _fp64_g);
  } else {
    _sel1 = vec2<f32>(df64_awayFromTie(_v0, a.x, a.y), 0.0);
  }
  return _sel1;
}

fn df64_v3_narrow(a: DF64Vec3) -> vec3<f32> {
  return (a.hi + a.lo);
}

fn df64_v3_of111(p0: vec2<f32>, p1: vec2<f32>, p2: vec2<f32>) -> DF64Vec3 {
  return DF64Vec3(vec3<f32>(p0.x, p1.x, p2.x), vec3<f32>(p0.y, p1.y, p2.y));
}
