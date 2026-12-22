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

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VsOut {
  let x = ((f32((vi & 1u)) * 4.0) - 1.0);
  let y = ((f32((vi >> 1u)) * 4.0) - 1.0);
  return VsOut(vec4<f32>(x, y, 0.0, 1.0), vec2<f32>(((x * 0.5) + 0.5), ((y * 0.5) + 0.5)));
}

@fragment
fn fs_newton(vo: VsOut) -> @location(0) vec4<f32> {
  let _fp64_g = textureLoad(_fp64, vec2<i32>(0, 0), 0).x;
  let _cse5 = bitcast<f32>(bitcast<u32>(0.0));
  let _licm0 = vec2<f32>(_cse5, _cse5);
  let span = pow(10.0, (-u.zoom_exp));
  let half = (vo.uv.x * 2.0);
  let _cse0 = (vo.uv.x < 0.5);
  let sx = (half - select(1.0, 0.0, _cse0));
  let dx = ((sx - 0.5) * span);
  let dy = (((vo.uv.y - 0.5) * span) * ((u.resolution.y / u.resolution.x) * 2.0));
  var fx: f32 = 0.0;
  var fy: f32 = 0.0;
  var it: f32 = 0.0;
  let _cse1 = vec2<f32>(u.center.hi.x, u.center.lo.x);
  let _cse2 = vec2<f32>(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    var zx: f32 = (df64_narrow(_cse1) + dx);
    var zy: f32 = (df64_narrow(_cse2) + dy);
    for (var j: u32 = 0u; (j < 48u); j = (j + 1u)) {
      let z2x = ((zx * zx) - (zy * zy));
      let z2y = ((zx * zy) * 2.0);
      let nx = (((z2x * zx) - (z2y * zy)) - 1.0);
      let ny = ((z2x * zy) + (z2y * zx));
      let gx = (z2x * 3.0);
      let gy = (z2y * 3.0);
      let inv = (1.0 / ((gx * gx) + (gy * gy)));
      let qx = (((nx * gx) + (ny * gy)) * inv);
      let qy = (((ny * gx) - (nx * gy)) * inv);
      zx = (zx - qx);
      zy = (zy - qy);
      it = select(it, (it + 1.0), (((qx * qx) + (qy * qy)) > 1e-14));
    }
    fx = zx;
    fy = zy;
  } else {
    var zx_1: vec2<f32> = df64_add(_cse1, vec2<f32>(dx, 0.0), _fp64_g);
    var zy_1: vec2<f32> = df64_add(_cse2, vec2<f32>(dy, 0.0), _fp64_g);
    let _cse3 = df64_add(vec2<f32>(1.0, 0.0), _licm0, _fp64_g);
    let _cse4 = vec2<f32>(3.0, 0.0);
    for (var j_1: u32 = 0u; (j_1 < 48u); j_1 = (j_1 + 1u)) {
      let z2x_1 = df64_sub(df64_sqr(zx_1, _fp64_g), df64_sqr(zy_1, _fp64_g), _fp64_g);
      let z2y_1 = (df64_mul(zx_1, zy_1, _fp64_g) * 2.0);
      let nx_1 = df64_sub(df64_sub(df64_mul(z2x_1, zx_1, _fp64_g), df64_mul(z2y_1, zy_1, _fp64_g), _fp64_g), _cse3, _fp64_g);
      let ny_1 = df64_add(df64_mul(z2x_1, zy_1, _fp64_g), df64_mul(z2y_1, zx_1, _fp64_g), _fp64_g);
      let gx_1 = df64_mul(z2x_1, _cse4, _fp64_g);
      let gy_1 = df64_mul(z2y_1, _cse4, _fp64_g);
      let inv_1 = df64_div(_cse3, df64_add(df64_sqr(gx_1, _fp64_g), df64_sqr(gy_1, _fp64_g), _fp64_g), _fp64_g);
      let qx_1 = df64_mul(df64_add(df64_mul(nx_1, gx_1, _fp64_g), df64_mul(ny_1, gy_1, _fp64_g), _fp64_g), inv_1, _fp64_g);
      let qy_1 = df64_mul(df64_sub(df64_mul(ny_1, gx_1, _fp64_g), df64_mul(nx_1, gy_1, _fp64_g), _fp64_g), inv_1, _fp64_g);
      zx_1 = df64_sub(df64_add(zx_1, _licm0, _fp64_g), df64_add(qx_1, _licm0, _fp64_g), _fp64_g);
      zy_1 = df64_sub(df64_add(zy_1, _licm0, _fp64_g), df64_add(qy_1, _licm0, _fp64_g), _fp64_g);
      let _ifc0 = (df64_narrow(df64_add(df64_sqr(qx_1, _fp64_g), df64_sqr(qy_1, _fp64_g), _fp64_g)) > 1e-14);
      it = select(it, (it + 1.0), _ifc0);
    }
    fx = df64_narrow(zx_1);
    fy = df64_narrow(zy_1);
  }
  let _lc0 = (fx - 1.0);
  let d0 = ((_lc0 * _lc0) + (fy * fy));
  let _gv0 = (fx + 0.5);
  let _lc2 = (fy - 0.8660254037844386);
  let _gv1 = (_gv0 * _gv0);
  let d1 = (_gv1 + (_lc2 * _lc2));
  let _lc4 = (fy + 0.8660254037844386);
  let d2 = (_gv1 + (_lc4 * _lc4));
  let c0 = vec3<f32>(0.91, 0.34, 0.22);
  let c1 = vec3<f32>(0.2, 0.66, 0.88);
  let c2 = vec3<f32>(0.98, 0.78, 0.22);
  let base = select(select(c2, c1, (d1 <= d2)), c0, ((d0 <= d1) && (d0 <= d2)));
  let speed = (1.0 - (it / 48.0));
  let rgb = (base * mix(0.25, 1.0, speed));
  return vec4<f32>(rgb, 1.0);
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

fn df64_sqr(a: vec2<f32>, _fp64_g: f32) -> vec2<f32> {
  var _v0: vec2<f32> = df64_twoSqr(a.x, _fp64_g);
  let _v1 = _v0.x;
  _v0.y = (_v0.y + ((a.x * a.y) * 2.0));
  let _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return select(vec2<f32>((_v1 * 2.0), 0.0), _v2, (max((bitcast<u32>(_v1) & 2147483647u), (bitcast<u32>(_v2.x) & 2147483647u)) < 2139095040u));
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
