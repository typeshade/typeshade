#version 300 es
precision highp float;
precision highp int;

struct DF64Vec2 {
  vec2 hi;
  vec2 lo;
};

struct Uniforms {
  DF64Vec2 center;
  DF64Vec2 st_a;
  DF64Vec2 st_b;
  vec2 resolution;
  float zoom_exp;
  float fp64;
};
layout(std140) uniform u_block_ {
  Uniforms u;
};

uniform highp sampler2D _fp64;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

float df64_rootScale(float a) {
  return mix(mix(1.0, 18446744073709552000.0, (a < 2.3283064365386963e-10)), 2.3283064365386963e-10, (a > 7.922816251426434e+28));
}

float df64_lengthScale(float largest) {
  return mix(mix(1.0, 7.737125245533627e+25, (largest < 9.094947017729282e-13)), 1.3552527156068805e-20, (largest > 4611686018427388000.0));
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

vec2 df64_twoSqr(float a, float _fp64_g) {
  bool _v0 = (abs(a) < 1.1641532182693481e-10);
  float _v1 = (a * mix(1.0, 4294967296.0, _v0));
  float _v2 = (_v1 * _v1);
  vec2 _v3 = df64_split(_v1, _fp64_g);
  float _v4 = (((((_v3.x * _v3.x) - _v2) * _fp64_g) + (((_v3.x * _v3.y) * 2.0) * _fp64_g)) + ((_v3.y * _v3.y) * _fp64_g));
  return (vec2(_v2, _v4) * mix(1.0, 5.421010862427522e-20, _v0));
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

vec2 df64_sqr(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqr(a.x, _fp64_g);
  float _v1 = _v0.x;
  _v0.y = (_v0.y + ((a.x * a.y) * 2.0));
  vec2 _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return mix(vec2((_v1 * 2.0), 0.0), _v2, bvec2((max((floatBitsToUint(_v1) & 2147483647u), (floatBitsToUint(_v2.x) & 2147483647u)) < 2139095040u)));
}

vec2 df64_sqrt(vec2 a, float _fp64_g) {
  bool _cse1 = (a.x == 0.0);
  bool _guard0 = (_cse1 == false);
  float _v0 = 0.0;
  if (_guard0) {
    _v0 = df64_rootScale(a.x);
  }
  vec2 _v1 = vec2(0.0);
  if (_guard0) {
    _v1 = (a * _v0);
  }
  float _v2 = 0.0;
  if (_guard0) {
    _v2 = (_fp64_g / sqrt(_v1.x));
  }
  float _v3 = 0.0;
  if (_guard0) {
    _v3 = (_v1.x * _v2);
  }
  vec2 _v4 = vec2(0.0);
  if (_guard0) {
    _v4 = (df64_twoSqr(_v3, _fp64_g) * _fp64_g);
  }
  float _v5 = 0.0;
  if (_guard0) {
    _v5 = df64_addInRange(_v1, (-_v4), _fp64_g).x;
  }
  vec2 _v6 = vec2(0.0);
  if (_guard0) {
    _v6 = df64_twoProd((_v2 * 0.5), _v5, _fp64_g);
  }
  vec2 _v7 = vec2(0.0);
  if (_guard0) {
    _v7 = (df64_addInRange(vec2(_v3, 0.0), _v6, _fp64_g) * mix(mix(1.0, 2.3283064365386963e-10, (_v0 > 1.0)), 65536.0, (_v0 < 1.0)));
  }
  vec2 _sel0;
  if (_cse1) {
    _sel0 = vec2(0.0, 0.0);
  } else {
    uint _cse0 = (floatBitsToUint(a.x) & 2147483647u);
    _sel0 = mix(vec2(a.x, 0.0), _v7, bvec2((max(_cse0, _cse0) < 2139095040u)));
  }
  return _sel0;
}

vec2 df64_floor(vec2 a, float _fp64_g) {
  float _v0 = floor(a.x);
  vec2 _sel1 = vec2(0.0);
  uint _lc0 = (floatBitsToUint(_v0) & 2147483647u);
  if ((max(_lc0, _lc0) < 2139095040u)) {
    _sel1 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel1 = vec2(_v0, 0.0);
  }
  return mix(vec2(_v0, 0.0), _sel1, bvec2((_v0 == a.x)));
}

vec2 df64_fract(vec2 a, float _fp64_g) {
  return df64_sub(a, df64_floor(a, _fp64_g), _fp64_g);
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}

DF64Vec2 df64_v2_twoSum(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = (a + b);
  vec2 _v1 = (((_v0 * _fp64_g) - a) * _fp64_g);
  vec2 _v2 = (((a - ((_v0 - _v1) * _fp64_g)) * _fp64_g) + (b - _v1));
  return DF64Vec2(_v0, _v2);
}

DF64Vec2 df64_v2_quickTwoSum(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = ((a + b) * _fp64_g);
  vec2 _v1 = (b - ((_v0 - a) * _fp64_g));
  return DF64Vec2(_v0, _v1);
}

DF64Vec2 df64_v2_add(DF64Vec2 a, DF64Vec2 b, float _fp64_g) {
  DF64Vec2 _v0 = df64_v2_twoSum(a.hi, b.hi, _fp64_g);
  DF64Vec2 _v1 = df64_v2_twoSum(a.lo, b.lo, _fp64_g);
  vec2 _v2 = (_v0.lo + _v1.hi);
  DF64Vec2 _v3 = df64_v2_quickTwoSum(_v0.hi, _v2, _fp64_g);
  vec2 _v4 = (_v3.lo + _v1.lo);
  DF64Vec2 _v5 = df64_v2_quickTwoSum(_v3.hi, _v4, _fp64_g);
  uvec2 _cse0 = uvec2(2147483647u);
  bvec2 _v6 = lessThan(max((floatBitsToUint(_v0.hi) & _cse0), (floatBitsToUint(_v5.hi) & _cse0)), uvec2(2139095040u));
  return DF64Vec2(mix((_v0.hi * 2.0), _v5.hi, _v6), mix(vec2(0.0), _v5.lo, _v6));
}

DF64Vec2 df64_v2_sub(DF64Vec2 a, DF64Vec2 b, float _fp64_g) {
  return df64_v2_add(a, DF64Vec2((-b.hi), (-b.lo)), _fp64_g);
}

vec2 df64_v2_length(DF64Vec2 a, float _fp64_g) {
  vec2 _v0 = vec2(a.hi.x, a.lo.x);
  vec2 _v1 = vec2(a.hi.y, a.lo.y);
  float _v2 = df64_lengthScale(max(abs(a.hi.x), abs(a.hi.y)));
  vec2 _v3 = (_v0 * _v2);
  vec2 _v4 = (_v1 * _v2);
  vec2 _v5 = df64_sqrt(df64_add(df64_sqr(_v3, _fp64_g), df64_sqr(_v4, _fp64_g), _fp64_g), _fp64_g);
  return (_v5 * mix(mix(1.0, 1.2924697071141057e-26, (_v2 > 1.0)), 73786976294838210000.0, (_v2 < 1.0)));
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  float _v0 = pow(10.0, (-u.zoom_exp));
  float _v1 = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float _v2 = (_v1 - mix(1.0, 0.0, _cse0));
  float _v3 = ((_v2 - 0.5) * _v0);
  float _v4 = (((uv.y - 0.5) * _v0) * ((u.resolution.y / u.resolution.x) * 2.0));
  bool _v5 = (_cse0 || (u.fp64 < 0.5));
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  vec2 _lc0 = df64_add(_cse1, vec2(_v3, 0.0), _fp64_g);
  vec2 _lc1 = df64_add(_cse2, vec2(_v4, 0.0), _fp64_g);
  DF64Vec2 _v6 = DF64Vec2(vec2(_lc0.x, _lc1.x), vec2(_lc0.y, _lc1.y));
  float _cse5 = uintBitsToFloat(floatBitsToUint(0.0));
  vec2 _cse4 = vec2(_cse5, _cse5);
  vec2 _lc2 = vec2(_cse5);
  DF64Vec2 _cse3 = DF64Vec2(_lc2, _lc2);
  DF64Vec2 _gv0 = df64_v2_add(_v6, _cse3, _fp64_g);
  vec2 _v7 = df64_v2_length(df64_v2_sub(_gv0, df64_v2_add(u.st_a, _cse3, _fp64_g), _fp64_g), _fp64_g);
  vec2 _v8 = df64_v2_length(df64_v2_sub(_gv0, df64_v2_add(u.st_b, _cse3, _fp64_g), _fp64_g), _fp64_g);
  float _v9 = df64_narrow(df64_fract((df64_sub(df64_add(_v7, _cse4, _fp64_g), df64_add(_v8, _cse4, _fp64_g), _fp64_g) * 0.25), _fp64_g));
  float _v10 = df64_narrow(df64_fract((df64_add(_v7, _v8, _fp64_g) * 0.0625), _fp64_g));
  vec2 _v11 = vec2((df64_narrow(_cse1) + _v3), (df64_narrow(_cse2) + _v4));
  float _v12 = length((_v11 - vec2(df64_narrow(vec2(u.st_a.hi.x, u.st_a.lo.x)), df64_narrow(vec2(u.st_a.hi.y, u.st_a.lo.y)))));
  float _v13 = length((_v11 - vec2(df64_narrow(vec2(u.st_b.hi.x, u.st_b.lo.x)), df64_narrow(vec2(u.st_b.hi.y, u.st_b.lo.y)))));
  float _v14 = fract(((_v12 - _v13) * 0.25));
  float _v15 = fract(((_v12 + _v13) * 0.0625));
  float _v16 = mix(_v9, _v14, _v5);
  float _v17 = mix(_v10, _v15, _v5);
  float _v18 = min(_v16, (1.0 - _v16));
  float _v19 = min(_v17, (1.0 - _v17));
  float _v20 = ((fwidth(_v18) * 1.2) + 0.0001);
  float _v21 = ((fwidth(_v19) * 1.2) + 0.0001);
  float _v22 = (1.0 - _smoothstep_f32(0.0, _v20, _v18));
  float _v23 = (1.0 - _smoothstep_f32(0.0, _v21, _v19));
  vec3 _v24 = mix(vec3(0.02, 0.07, 0.13), vec3(0.04, 0.12, 0.2), uv.y);
  _ret = vec4((((_v24 + (vec3(0.0, 0.06, 0.08) * _v16)) + (vec3(0.25, 0.95, 0.95) * (_v22 * 0.9))) + (vec3(0.95, 0.7, 0.25) * (_v23 * 0.35))), 1.0);
}
