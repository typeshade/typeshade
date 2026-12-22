#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  vec2 origin;
  float span;
};
layout(std140) uniform u_block_ {
  Uniforms u;
};

uniform highp sampler2D _fp64;
vec3 df64_quotientScale(float a, float b) {
  float _v0 = abs(a);
  float _v1 = abs(b);
  float _v2 = mix(mix(1.0, 18446744073709552000.0, (max(_v0, _v1) < 1.0)), 2.3283064365386963e-10, (max(_v0, _v1) > 7.922816251426434e+28));
  bool _v3 = (_v0 < _v1);
  return vec3(mix((_v2 * 0.5), _v2, _v3), _v2, mix(2.0, 1.0, _v3));
}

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

vec2 df64_split(float a, float _fp64_g) {
  float _v0 = uintBitsToFloat((floatBitsToUint(a) & 4294963200u));
  float _v1 = ((a * _fp64_g) - _v0);
  return vec2(_v0, _v1);
}

vec2 df64_twoProd(float a, float b, float _fp64_g) {
  bool _v0 = (abs(a) < 1.1641532182693481e-10);
  bool _v1 = (abs(b) < 1.1641532182693481e-10);
  float _v2 = (a * mix(1.0, 4294967296.0, _v0));
  float _v3 = (b * mix(1.0, 4294967296.0, _v1));
  float _v4 = (_v2 * _v3);
  vec2 _v5 = df64_split(_v2, _fp64_g);
  vec2 _v6 = df64_split(_v3, _fp64_g);
  float _v7 = (((((_v5.x * _v6.x) - _v4) + (_v5.x * _v6.y)) + (_v5.y * _v6.x)) + (_v5.y * _v6.y));
  float _v8 = (mix(1.0, 2.3283064365386963e-10, _v0) * mix(1.0, 2.3283064365386963e-10, _v1));
  return (vec2(_v4, _v7) * _v8);
}

vec2 df64_add(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoSum(a.x, b.x, _fp64_g);
  float _v1 = _v0.x;
  vec2 _v2 = df64_twoSum(a.y, b.y, _fp64_g);
  _v0.y = (_v0.y + _v2.x);
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + _v2.y);
  vec2 _v3 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return mix(vec2((_v1 * 2.0), 0.0), _v3, bvec2((max((floatBitsToUint(_v1) & 2147483647u), (floatBitsToUint(_v3.x) & 2147483647u)) < 2139095040u)));
}

vec2 df64_addInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoSum(a.x, b.x, _fp64_g);
  vec2 _v2 = df64_twoSum(a.y, b.y, _fp64_g);
  _v0.y = (_v0.y + _v2.x);
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + _v2.y);
  vec2 _v3 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return _v3;
}

vec2 df64_sub(vec2 a, vec2 b, float _fp64_g) {
  return df64_add(a, (-b), _fp64_g);
}

vec2 df64_mul(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  float _v1 = _v0.x;
  _v0.y = (_v0.y + (a.x * b.y));
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + (a.y * b.x));
  vec2 _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return mix(vec2((_v1 * 2.0), 0.0), _v2, bvec2((max((floatBitsToUint(_v1) & 2147483647u), (floatBitsToUint(_v2.x) & 2147483647u)) < 2139095040u)));
}

vec2 df64_mulInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  _v0.y = (_v0.y + (a.x * b.y));
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + (a.y * b.x));
  vec2 _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return _v2;
}

vec2 df64_div(vec2 a, vec2 b, float _fp64_g) {
  vec3 _v0 = df64_quotientScale(a.x, b.x);
  vec2 _v1 = (a * _v0.x);
  vec2 _v2 = (b * _v0.y);
  float _v3 = (_fp64_g / _v2.x);
  vec2 _v4 = (_v1 * _v3);
  float _v5 = df64_addInRange(_v1, (-df64_mulInRange(_v2, _v4, _fp64_g)), _fp64_g).x;
  vec2 _v6 = df64_twoProd(_v3, _v5, _fp64_g);
  vec2 _v7 = df64_addInRange(_v4, _v6, _fp64_g);
  vec2 _v8 = (mix(vec2(_v4.x, 0.0), _v7, bvec2((max((floatBitsToUint(_v5) & 2147483647u), (floatBitsToUint(_v4.x) & 2147483647u)) < 2139095040u))) * _v0.z);
  return mix(vec2(_v8.x, 0.0), _v8, bvec2(((floatBitsToUint(_v8.x) & 2147483647u) < 2139095040u)));
}

bool df64_gt(vec2 a, vec2 b) {
  return ((a.x > b.x) || ((a.x == b.x) && (a.y > b.y)));
}

bool df64_eq(vec2 a, vec2 b) {
  return ((a.x == b.x) && (a.y == b.y));
}

vec2 df64_floor(vec2 a, float _fp64_g) {
  float _v0 = floor(a.x);
  vec2 _sel1;
  if (((floatBitsToUint(_v0) & 2147483647u) < 2139095040u)) {
    _sel1 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel1 = vec2(_v0, 0.0);
  }
  return mix(vec2(_v0, 0.0), _sel1, bvec2((_v0 == a.x)));
}

vec2 df64_fract(vec2 a, float _fp64_g) {
  return df64_sub(a, df64_floor(a, _fp64_g), _fp64_g);
}

vec2 df64_round(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_floor(a, _fp64_g);
  vec2 _v1 = df64_sub(a, _v0, _fp64_g);
  bool _v2 = (((_v0.x - (floor((_v0.x * 0.5)) * 2.0)) + (_v0.y - (floor((_v0.y * 0.5)) * 2.0))) == 1.0);
  vec2 _sel2 = vec2(0.0);
  vec2 _cse0 = vec2(0.5, 0.0);
  if ((df64_gt(_v1, _cse0) || (df64_eq(_v1, _cse0) && _v2))) {
    _sel2 = df64_add(_v0, vec2(1.0, 0.0), _fp64_g);
  } else {
    _sel2 = _v0;
  }
  return _sel2;
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  vec2 origin = df64_mul(u.origin, vec2(2.5, 0.0), _fp64_g);
  float offset = (u.span * (uv.x - 0.5));
  vec2 _gv0 = df64_add(origin, vec2(offset, 0.0), _fp64_g);
  vec2 _i0_stripe = vec2(0.125, 0.0);
  float _cse1 = uintBitsToFloat(floatBitsToUint(0.0));
  vec2 _cse0 = vec2(_cse1, _cse1);
  vec2 _i0ret = df64_fract(df64_div(df64_add(_gv0, _cse0, _fp64_g), df64_add(_i0_stripe, _cse0, _fp64_g), _fp64_g), _fp64_g);
  vec2 _lc1 = df64_round(df64_add(origin, _cse0, _fp64_g), _fp64_g);
  float _gv1 = df64_narrow(vec2(_i0ret.x, _i0ret.y));
  vec3 narrowed = vec3(0.0, df64_narrow(vec2(_lc1.x, _lc1.y)), 0.0);
  float flat_ = fract((df64_narrow(_gv0) * 8.0));
  float _sel0 = mix(_gv1, flat_, (uv.x < 0.5));
  float drift = abs((_gv1 - flat_));
  _ret = vec4(_sel0, drift, fract((narrowed.y * 0.5)), 1.0);
}
