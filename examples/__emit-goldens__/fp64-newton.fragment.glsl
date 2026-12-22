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

vec2 df64_sqr(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqr(a.x, _fp64_g);
  float _v1 = _v0.x;
  _v0.y = (_v0.y + ((a.x * a.y) * 2.0));
  vec2 _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return mix(vec2((_v1 * 2.0), 0.0), _v2, bvec2((max((floatBitsToUint(_v1) & 2147483647u), (floatBitsToUint(_v2.x) & 2147483647u)) < 2139095040u)));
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

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  float _cse5 = uintBitsToFloat(floatBitsToUint(0.0));
  vec2 _licm0 = vec2(_cse5, _cse5);
  float _v0 = pow(10.0, (-u.zoom_exp));
  float _v1 = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float _v2 = (_v1 - mix(1.0, 0.0, _cse0));
  float _v3 = ((_v2 - 0.5) * _v0);
  float _v4 = (((uv.y - 0.5) * _v0) * ((u.resolution.y / u.resolution.x) * 2.0));
  float _v5 = 0.0;
  float _v6 = 0.0;
  float _v7 = 0.0;
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    float _v8 = (df64_narrow(_cse1) + _v3);
    float _v9 = (df64_narrow(_cse2) + _v4);
    for (uint _v10 = 0u; (_v10 < 48u); _v10 = (_v10 + 1u)) {
      float _v11 = ((_v8 * _v8) - (_v9 * _v9));
      float _v12 = ((_v8 * _v9) * 2.0);
      float _v13 = (((_v11 * _v8) - (_v12 * _v9)) - 1.0);
      float _v14 = ((_v11 * _v9) + (_v12 * _v8));
      float _v15 = (_v11 * 3.0);
      float _v16 = (_v12 * 3.0);
      float _v17 = (1.0 / ((_v15 * _v15) + (_v16 * _v16)));
      float _v18 = (((_v13 * _v15) + (_v14 * _v16)) * _v17);
      float _v19 = (((_v14 * _v15) - (_v13 * _v16)) * _v17);
      _v8 = (_v8 - _v18);
      _v9 = (_v9 - _v19);
      _v7 = mix(_v7, (_v7 + 1.0), (((_v18 * _v18) + (_v19 * _v19)) > 1e-14));
    }
    _v5 = _v8;
    _v6 = _v9;
  } else {
    vec2 _v20 = df64_add(_cse1, vec2(_v3, 0.0), _fp64_g);
    vec2 _v21 = df64_add(_cse2, vec2(_v4, 0.0), _fp64_g);
    vec2 _cse3 = df64_add(vec2(1.0, 0.0), _licm0, _fp64_g);
    vec2 _cse4 = vec2(3.0, 0.0);
    for (uint _v22 = 0u; (_v22 < 48u); _v22 = (_v22 + 1u)) {
      vec2 _v23 = df64_sub(df64_sqr(_v20, _fp64_g), df64_sqr(_v21, _fp64_g), _fp64_g);
      vec2 _v24 = (df64_mul(_v20, _v21, _fp64_g) * 2.0);
      vec2 _v25 = df64_sub(df64_sub(df64_mul(_v23, _v20, _fp64_g), df64_mul(_v24, _v21, _fp64_g), _fp64_g), _cse3, _fp64_g);
      vec2 _v26 = df64_add(df64_mul(_v23, _v21, _fp64_g), df64_mul(_v24, _v20, _fp64_g), _fp64_g);
      vec2 _v27 = df64_mul(_v23, _cse4, _fp64_g);
      vec2 _v28 = df64_mul(_v24, _cse4, _fp64_g);
      vec2 _v29 = df64_div(_cse3, df64_add(df64_sqr(_v27, _fp64_g), df64_sqr(_v28, _fp64_g), _fp64_g), _fp64_g);
      vec2 _v30 = df64_mul(df64_add(df64_mul(_v25, _v27, _fp64_g), df64_mul(_v26, _v28, _fp64_g), _fp64_g), _v29, _fp64_g);
      vec2 _v31 = df64_mul(df64_sub(df64_mul(_v26, _v27, _fp64_g), df64_mul(_v25, _v28, _fp64_g), _fp64_g), _v29, _fp64_g);
      _v20 = df64_sub(df64_add(_v20, _licm0, _fp64_g), df64_add(_v30, _licm0, _fp64_g), _fp64_g);
      _v21 = df64_sub(df64_add(_v21, _licm0, _fp64_g), df64_add(_v31, _licm0, _fp64_g), _fp64_g);
      bool _ifc0 = (df64_narrow(df64_add(df64_sqr(_v30, _fp64_g), df64_sqr(_v31, _fp64_g), _fp64_g)) > 1e-14);
      _v7 = mix(_v7, (_v7 + 1.0), _ifc0);
    }
    _v5 = df64_narrow(_v20);
    _v6 = df64_narrow(_v21);
  }
  float _lc0 = (_v5 - 1.0);
  float _v32 = ((_lc0 * _lc0) + (_v6 * _v6));
  float _gv0 = (_v5 + 0.5);
  float _lc2 = (_v6 - 0.8660254037844386);
  float _gv1 = (_gv0 * _gv0);
  float _v33 = (_gv1 + (_lc2 * _lc2));
  float _lc4 = (_v6 + 0.8660254037844386);
  float _v34 = (_gv1 + (_lc4 * _lc4));
  vec3 _v35 = mix(mix(vec3(0.98, 0.78, 0.22), vec3(0.2, 0.66, 0.88), bvec3((_v33 <= _v34))), vec3(0.91, 0.34, 0.22), bvec3(((_v32 <= _v33) && (_v32 <= _v34))));
  float _v36 = (1.0 - (_v7 / 48.0));
  _ret = vec4((_v35 * mix(0.25, 1.0, _v36)), 1.0);
}
