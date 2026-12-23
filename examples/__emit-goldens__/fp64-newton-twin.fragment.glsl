#version 300 es
precision highp float;
precision highp int;

struct DF64Vec2 {
  vec2 hi;
  vec2 lo;
};

struct Uniforms {
  DF64Vec2 center;
  vec2 resolution;
  float zoom_exp;
  float fp64;
};
layout(std140) uniform u_block_ {
  Uniforms u;
};

uniform highp sampler2D _fp64;
vec2 df64_twoSum(float a, float b, float _fp64_g) {
  float _v0 = (a + b);
  float _v1 = (((_v0 * _fp64_g) - a) * _fp64_g);
  float _v2 = (((a - ((_v0 - _v1) * _fp64_g)) * _fp64_g) + (b - _v1));
  return vec2(_v0, _v2);
}

vec2 df64_quickTwoSum(float a, float b, float _fp64_g) {
  float _v0 = ((a + b) * _fp64_g);
  float _v1 = (b - ((_v0 - a) * _fp64_g));
  return vec2(_v0, _v1);
}

vec2 df64_addInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoSum(a.x, b.x, _fp64_g);
  vec2 _v1 = df64_twoSum(a.y, b.y, _fp64_g);
  vec2 _v2 = df64_quickTwoSum(_v0.x, (_v0.y + _v1.x), _fp64_g);
  return df64_quickTwoSum(_v2.x, (_v2.y + _v1.y), _fp64_g);
}

vec2 df64_add(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_addInRange(a, b, _fp64_g);
  return mix(vec2(((a.x + b.x) * 1.0000001192092896), 0.0), _v0, bvec2(((floatBitsToUint(_v0.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_sum(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoSum(a.x, b.x, _fp64_g);
  vec2 _v1 = df64_quickTwoSum(_v0.x, (_v0.y + (a.y + b.y)), _fp64_g);
  return mix(vec2((_v0.x * 1.0000001192092896), 0.0), _v1, bvec2(((floatBitsToUint(_v1.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_difference(vec2 a, vec2 b, float _fp64_g) {
  return df64_sum(a, (-b), _fp64_g);
}

vec2 df64_split(float a, float _fp64_g) {
  float _v0 = uintBitsToFloat((floatBitsToUint(a) & 4294963200u));
  float _v1 = ((a * _fp64_g) - _v0);
  return vec2(_v0, _v1);
}

float df64_lessPair(float a, vec2 b, float _fp64_g) {
  return (((a - b.x) * _fp64_g) - b.y);
}

vec2 df64_div(vec2 a, vec2 b, float _fp64_g) {
  uint _v0 = max(min((floatBitsToUint(a.x) & 2139095040u), 2122317824u), 8388608u);
  uint _v1 = max(min((floatBitsToUint(b.x) & 2139095040u), 2122317824u), 8388608u);
  uint _v2 = (2130706432u - _v1);
  uint _v3 = (_v0 + _v2);
  uint _v4 = ((_v3 >> 1u) & 2139095040u);
  uint _v5 = (2130706432u - _v0);
  float _v6 = uintBitsToFloat(_v4);
  float _v7 = uintBitsToFloat((_v3 - _v4));
  vec2 _v8 = (a * uintBitsToFloat(_v5));
  vec2 _v9 = (b * uintBitsToFloat(_v2));
  float _v10 = (_fp64_g / _v9.x);
  vec2 _v11 = df64_split(_v9.x, _fp64_g);
  float _v12 = (_v8.x * _v10);
  float _v13 = (_v12 * _v9.x);
  vec2 _v14 = df64_split(_v12, _fp64_g);
  float _v15 = (((((_v14.x * _v11.x) - _v13) + (_v14.x * _v11.y)) + (_v14.y * _v11.x)) + (_v14.y * _v11.y));
  vec2 _v17 = df64_twoSum(((_v8.x - _v13) * _fp64_g), (-_v15), _fp64_g);
  float _v18 = ((_v12 + ((_v17.x + (_v8.y - (_v12 * _v9.y))) * _v10)) * _fp64_g);
  float _v19 = ((_v18 - _v12) * _fp64_g);
  vec2 _v20 = df64_twoSum(_v17.x, (_v8.y - (_v18 * _v9.y)), _fp64_g);
  float _v21 = ((((_v20.x - (_v19 * _v11.x)) * _fp64_g) - (_v19 * _v11.y)) * _fp64_g);
  float _v22 = (_v17.y + _v20.y);
  float _v23 = ((_v21 + _v22) * _v10);
  float _v24 = (_v23 * _v9.x);
  vec2 _v25 = df64_split(_v23, _fp64_g);
  float _v26 = (((((_v25.x * _v11.x) - _v24) + (_v25.x * _v11.y)) + (_v25.y * _v11.x)) + (_v25.y * _v11.y));
  vec2 _v27 = ((df64_quickTwoSum(_v18, (_v23 + (((df64_lessPair(_v21, vec2(_v24, _v26), _fp64_g) + _v22) - (_v23 * _v9.y)) * _v10)), _fp64_g) * _v6) * _v7);
  return mix(vec2((((_v12 * 2.0) * _v6) * _v7), 0.0), _v27, bvec2(((floatBitsToUint(_v27.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_twoProd(float a, float b, float _fp64_g) {
  uint _v0 = max(min((floatBitsToUint(a) & 2139095040u), 2122317824u), 8388608u);
  uint _v1 = (2130706432u - _v0);
  float _v2 = uintBitsToFloat(_v1);
  float _v3 = uintBitsToFloat(_v0);
  float _v4 = (a * _v2);
  float _v5 = (b * _v3);
  float _v6 = df64_split(_v5, _fp64_g).y;
  float _v7 = (_v4 * _v5);
  vec2 _v8 = df64_split(_v4, _fp64_g);
  float _v9 = (_v5 - _v6);
  float _v10 = (((((_v8.x * _v9) - _v7) + (_v8.x * _v6)) + (_v8.y * _v9)) + (_v8.y * _v6));
  return vec2(_v7, _v10);
}

vec2 df64_mul(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  vec2 _v1 = df64_quickTwoSum(_v0.x, (_v0.y + (a.x * b.y)), _fp64_g);
  vec2 _v2 = df64_quickTwoSum(_v1.x, (_v1.y + (a.y * b.x)), _fp64_g);
  return mix(vec2((_v0.x * 2.0), 0.0), _v2, bvec2(((floatBitsToUint(_v2.x) & 2147483647u) < 2139095040u)));
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}

vec2 df64_product(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  return vec2(_v0.x, ((_v0.y + (((a.x * b.y) + (a.y * b.x)) * _fp64_g)) * _fp64_g));
}

vec2 df64_scale(vec2 a, float by) {
  vec2 _v0 = (a * by);
  return mix(vec2(_v0.x, 0.0), _v0, bvec2(((floatBitsToUint(_v0.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_twoSqrInRange(float a, float _fp64_g) {
  float _v0 = (a * a);
  vec2 _v1 = df64_split(a, _fp64_g);
  float _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2(_v0, _v2);
}

vec2 df64_square(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqrInRange(a.x, _fp64_g);
  return vec2(_v0.x, ((_v0.y + (((a.x * a.y) * 2.0) * _fp64_g)) * _fp64_g));
}

vec2 df64_sub(vec2 a, vec2 b, float _fp64_g) {
  return df64_add(a, (-b), _fp64_g);
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  float span = pow(10.0, (-u.zoom_exp));
  float half_ = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float sx = (half_ - mix(1.0, 0.0, _cse0));
  float dx = ((sx - 0.5) * span);
  float dy = (((uv.y - 0.5) * span) * ((u.resolution.y / u.resolution.x) * 2.0));
  float fx = 0.0;
  float fy = 0.0;
  float it = 0.0;
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    float zx = (df64_narrow(_cse1) + dx);
    float zy = (df64_narrow(_cse2) + dy);
    for (uint j = 0u; (j < 48u); j = (j + 1u)) {
      float z2x = ((zx * zx) - (zy * zy));
      float z2y = ((zx * zy) * 2.0);
      float nx = (((z2x * zx) - (z2y * zy)) - 1.0);
      float ny = ((z2x * zy) + (z2y * zx));
      float gx = (z2x * 3.0);
      float gy = (z2y * 3.0);
      float inv = (1.0 / ((gx * gx) + (gy * gy)));
      float qx = (((nx * gx) + (ny * gy)) * inv);
      float qy = (((ny * gx) - (nx * gy)) * inv);
      zx = (zx - qx);
      zy = (zy - qy);
      it = mix(it, (it + 1.0), (((qx * qx) + (qy * qy)) > 1e-14));
    }
    fx = zx;
    fy = zy;
  } else {
    vec2 zx_1 = df64_add(_cse1, vec2(dx, 0.0), _fp64_g);
    vec2 zy_1 = df64_add(_cse2, vec2(dy, 0.0), _fp64_g);
    vec2 _cse3 = vec2(1.0, 0.0);
    vec2 _cse4 = vec2(3.0, 0.0);
    for (uint j_1 = 0u; (j_1 < 48u); j_1 = (j_1 + 1u)) {
      vec2 z2x_1 = df64_difference(df64_square(zx_1, _fp64_g), df64_square(zy_1, _fp64_g), _fp64_g);
      vec2 z2y_1 = df64_scale(df64_mul(zx_1, zy_1, _fp64_g), 2.0);
      vec2 nx_1 = df64_difference(df64_difference(df64_product(z2x_1, zx_1, _fp64_g), df64_product(z2y_1, zy_1, _fp64_g), _fp64_g), _cse3, _fp64_g);
      vec2 ny_1 = df64_sum(df64_product(z2x_1, zy_1, _fp64_g), df64_product(z2y_1, zx_1, _fp64_g), _fp64_g);
      vec2 gx_1 = df64_mul(z2x_1, _cse4, _fp64_g);
      vec2 gy_1 = df64_mul(z2y_1, _cse4, _fp64_g);
      vec2 inv_1 = df64_div(_cse3, df64_sum(df64_square(gx_1, _fp64_g), df64_square(gy_1, _fp64_g), _fp64_g), _fp64_g);
      vec2 qx_1 = df64_mul(df64_sum(df64_product(nx_1, gx_1, _fp64_g), df64_product(ny_1, gy_1, _fp64_g), _fp64_g), inv_1, _fp64_g);
      vec2 qy_1 = df64_mul(df64_difference(df64_product(ny_1, gx_1, _fp64_g), df64_product(nx_1, gy_1, _fp64_g), _fp64_g), inv_1, _fp64_g);
      zx_1 = df64_sub(zx_1, qx_1, _fp64_g);
      zy_1 = df64_sub(zy_1, qy_1, _fp64_g);
      bool _ifc0 = (df64_narrow(df64_sum(df64_square(qx_1, _fp64_g), df64_square(qy_1, _fp64_g), _fp64_g)) > 1e-14);
      it = mix(it, (it + 1.0), _ifc0);
    }
    fx = df64_narrow(zx_1);
    fy = df64_narrow(zy_1);
  }
  float _lc0 = (fx - 1.0);
  float d0 = ((_lc0 * _lc0) + (fy * fy));
  float _gv0 = (fx + 0.5);
  float _lc2 = (fy - 0.8660254037844386);
  float _gv1 = (_gv0 * _gv0);
  float d1 = (_gv1 + (_lc2 * _lc2));
  float _lc4 = (fy + 0.8660254037844386);
  float d2 = (_gv1 + (_lc4 * _lc4));
  vec3 c0 = vec3(0.91, 0.34, 0.22);
  vec3 c1 = vec3(0.2, 0.66, 0.88);
  vec3 c2 = vec3(0.98, 0.78, 0.22);
  vec3 base = mix(mix(c2, c1, bvec3((d1 <= d2))), c0, bvec3(((d0 <= d1) && (d0 <= d2))));
  float speed = (1.0 - (it / 48.0));
  vec3 rgb = (base * mix(0.25, 1.0, speed));
  _ret = vec4(rgb, 1.0);
}
