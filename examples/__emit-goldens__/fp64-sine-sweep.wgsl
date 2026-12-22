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
  let _v4 = df64_narrow(df64_sinReduced(df64_reduce(_v3, _fp64_g), 0, _fp64_g));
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

fn df64_narrow(a: vec2<f32>) -> f32 {
  return (a.x + a.y);
}

fn df64_mulHigh(a: u32, b: u32) -> u32 {
  let _v0 = (a >> 16u);
  let _v1 = (a & 65535u);
  let _v2 = (b >> 16u);
  let _v3 = (b & 65535u);
  let _v4 = (_v1 * _v2);
  let _v5 = (_v0 * _v3);
  return ((((_v0 * _v2) + (_v4 >> 16u)) + (_v5 >> 16u)) + (((((_v1 * _v3) >> 16u) + (_v4 & 65535u)) + (_v5 & 65535u)) >> 16u));
}

fn df64_quarterTurns(bits: u32) -> vec2<u32> {
  let _v0 = ((bits >> 23u) & 255u);
  let _v1 = ((bits & 8388607u) | 8388608u);
  let _v2 = (_v0 - 24u);
  let _gv0 = (_v2 >> 5u);
  let _v3 = ((_gv0 & 4u) != 0u);
  let _v4 = select(0u, 2734261102u, _v3);
  let _v5 = select(0u, 1313084713u, _v3);
  let _v6 = select(0u, 4230436817u, _v3);
  let _v7 = select(0u, 4113882560u, _v3);
  let _v8 = select(2734261102u, 3680671129u, _v3);
  let _v9 = select(1313084713u, 1011060801u, _v3);
  let _v10 = select(4230436817u, 4266746795u, _v3);
  let _v11 = ((_gv0 & 2u) != 0u);
  let _v12 = select(_v4, _v6, _v11);
  let _v13 = select(_v5, _v7, _v11);
  let _v14 = select(_v6, _v8, _v11);
  let _v15 = select(_v7, _v9, _v11);
  let _v16 = select(_v8, _v10, _v11);
  let _v17 = ((_gv0 & 1u) != 0u);
  let _v18 = select(_v12, _v13, _v17);
  let _v19 = select(_v13, _v14, _v17);
  let _v20 = select(_v14, _v15, _v17);
  let _v21 = select(_v15, _v16, _v17);
  let _v22 = (_v2 & 31u);
  let _gv1 = (31u - _v22);
  let _v23 = ((_v18 << _v22) | ((_v19 >> 1u) >> _gv1));
  let _v24 = ((_v19 << _v22) | ((_v20 >> 1u) >> _gv1));
  let _v25 = ((_v20 << _v22) | ((_v21 >> 1u) >> _gv1));
  let _v26 = (_v1 * _v24);
  let _gv2 = (_v0 >= 24u);
  var _v27: u32;
  if (_gv2) {
    _v27 = (_v26 + df64_mulHigh(_v1, _v25));
  }
  var _sel0: vec2<u32>;
  if (_gv2) {
    _sel0 = vec2<u32>((((_v1 * _v23) + df64_mulHigh(_v1, _v24)) + select(0u, 1u, (_v27 < _v26))), _v27);
  } else {
    _sel0 = vec2<u32>(0u, 0u);
  }
  return _sel0;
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

fn df64_mulInRange(a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_twoProdInRange(a.x, b.x, _fp64_g);
  let _v1 = df64_quickTwoSum(_v0.x, (_v0.y + (a.x * b.y)), _fp64_g);
  return df64_quickTwoSum(_v1.x, (_v1.y + (a.y * b.x)), _fp64_g);
}

fn df64_reduceLarge(a: vec2<f32>, _fp64_g: f32) -> vec3<f32> {
  let _cse0 = bitcast<u32>(a.x);
  let _v1 = bitcast<u32>(a.y);
  let _v2 = df64_quarterTurns(_cse0);
  let _v3 = df64_quarterTurns(_v1);
  let _v4 = (((_cse0 ^ _v1) >> 31u) == 1u);
  let _v5 = select((_v2.y + _v3.y), (_v2.y - _v3.y), _v4);
  let _v6 = select(0u, 1u, select((_v5 < _v2.y), (_v2.y < _v3.y), _v4));
  let _v7 = select(((_v2.x + _v3.x) + _v6), ((_v2.x - _v3.x) - _v6), _v4);
  let _v8 = ((_v7 + 536870912u) >> 30u);
  let _v9 = i32((_v7 - (_v8 << 30u)));
  let _v10 = df64_quickTwoSum((f32((_v9 >> 14)) * 0.0000152587890625), (f32(((u32((_v9 & 16383)) << 10u) | (_v5 >> 22u))) * 9.094947017729282e-13), _fp64_g);
  let _v11 = df64_mulInRange(df64_quickTwoSum(_v10.x, (_v10.y + (f32((_v5 & 4194303u)) * 2.168404344971009e-19)), _fp64_g), vec2<f32>(1.5707963705062866, -4.371138828673793e-8), _fp64_g);
  return select(vec3<f32>(sin(a.x), 0.0, 0.0), (vec3<f32>(_v11.x, _v11.y, f32(_v8)) * select(1.0, -1.0, (a.x < 0.0))), ((_cse0 & 2147483647u) < 2139095040u));
}

fn df64_reduce(a: vec2<f32>, _fp64_g: f32) -> vec3<f32> {
  if ((abs(a.x) >= 1024.0)) {
    return df64_reduceLarge(a, _fp64_g);
  }
  let _v0 = floor(((a.x * 0.6366197466850281) + 0.5));
  let _v1 = df64_twoSum((a.x - (_v0 * 1.57080078125)), (_v0 * 0.000004454515874385834), _fp64_g);
  let _v2 = df64_twoSum(a.y, (_v0 * -6.077272018956137e-11), _fp64_g);
  let _v3 = df64_addInRange(_v1, df64_quickTwoSum(_v2.x, (_v2.y + (_v0 * 1.7151245100058819e-15)), _fp64_g), _fp64_g);
  return vec3<f32>(_v3.x, _v3.y, _v0);
}

fn df64_twoSqrInRange(a: f32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (a * a);
  let _v1 = df64_split(a, _fp64_g);
  let _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2<f32>(_v0, _v2);
}

fn df64_sqrInRange(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_twoSqrInRange(a.x, _fp64_g);
  return df64_quickTwoSum(_v0.x, (_v0.y + ((a.x * a.y) * 2.0)), _fp64_g);
}

fn df64_plusSmallProduct(c: vec2<f32>, a: vec2<f32>, b: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  let _v0 = df64_twoProdInRange(a.x, b.x, _fp64_g);
  let _v1 = (_v0.y + ((a.x * b.y) + (a.y * b.x)));
  let _v2 = df64_quickTwoSum(c.x, _v0.x, _fp64_g);
  return df64_quickTwoSum(_v2.x, (_v2.y + (c.y + _v1)), _fp64_g);
}

fn df64_sinReduced(angle: vec3<f32>, quarters: i32, _fp64_g: f32) -> vec2<f32> {
  let _v0 = (i32(angle.z) + quarters);
  let _v1 = ((_v0 & 1) == 0);
  let _v2 = vec2<f32>(angle.x, angle.y);
  let _v3 = df64_sqrInRange(_v2, _fp64_g);
  let _v4 = select(vec2<f32>(-0.5, 0.0), vec2<f32>(-0.1666666716337204, 4.967053879312289e-9), _v1);
  let _v5 = select(vec2<f32>(0.0416666679084301, -1.2417634698280722e-9), vec2<f32>(0.008333333767950535, -4.34617203337595e-10), _v1);
  let _v6 = select(vec2<f32>(-0.0013888889225199819, 3.3631094437103215e-11), vec2<f32>(-0.00019841270113829523, 2.725596874933456e-12), _v1);
  let _v7 = select(vec2<f32>(0.000024801587642286904, -3.40699609366682e-13), vec2<f32>(0.0000027557318844628753, 3.793571224297229e-14), _v1);
  let _v8 = select(-2.755731998149713e-7, -2.5052107943679403e-8, _v1);
  let _v9 = select(2.0876755879584152e-9, 1.6059044372074283e-10, _v1);
  let _v10 = select(-1.147074536050896e-11, -7.647163609812713e-13, _v1);
  let _v11 = select(4.7794772561329454e-14, 2.8114573589663704e-15, _v1);
  let _v13 = df64_quickTwoSum(_v7.x, (_v7.y + (_v3.x * (_v8 + (_v3.x * (_v9 + (_v3.x * (_v10 + (_v3.x * _v11)))))))), _fp64_g);
  let _v14 = df64_plusSmallProduct(_v6, _v3, _v13, _fp64_g);
  let _v15 = df64_plusSmallProduct(_v5, _v3, _v14, _fp64_g);
  let _v16 = df64_plusSmallProduct(_v4, _v3, _v15, _fp64_g);
  let _v17 = select(vec2<f32>(1.0, 0.0), _v2, _v1);
  let _v18 = df64_plusSmallProduct(_v17, df64_mulInRange(_v3, _v17, _fp64_g), _v16, _fp64_g);
  return select((-_v18), _v18, ((_v0 & 2) == 0));
}
