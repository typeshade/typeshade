#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  float time;
  vec2 resolution;
  vec2 epoch;
  float speed;
  float fp64;
};
layout(std140) uniform U_block_ {
  Uniforms U;
};

uniform highp sampler2D _fp64;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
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

vec2 df64_floor(vec2 a, float _fp64_g) {
  float _v0 = floor(a.x);
  vec2 _sel0 = vec2(0.0);
  uint _lc0 = (floatBitsToUint(_v0) & 2147483647u);
  if ((max(_lc0, _lc0) < 2139095040u)) {
    _sel0 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel0 = vec2(_v0, 0.0);
  }
  return mix(vec2(_v0, 0.0), _sel0, bvec2((_v0 == a.x)));
}

vec2 df64_fract(vec2 a, float _fp64_g) {
  return df64_sub(a, df64_floor(a, _fp64_g), _fp64_g);
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  float _v0 = df64_narrow(df64_fract(df64_mul(df64_add(U.epoch, vec2(U.time, 0.0), _fp64_g), vec2(U.speed, 0.0), _fp64_g), _fp64_g));
  float _v1 = fract(((df64_narrow(U.epoch) + U.time) * U.speed));
  bool _cse0 = (uv.x < 0.5);
  bool _v2 = (_cse0 || (U.fp64 < 0.5));
  float _v3 = mix(_v0, _v1, _v2);
  float _v4 = (uv.x * 2.0);
  float _v5 = (_v4 - mix(1.0, 0.0, _cse0));
  float _cse2 = ((U.resolution.x * 0.5) / U.resolution.y);
  float _cse3 = ((uv.y * 2.0) - 1.0);
  float _gv0 = (((_v5 * 2.0) - 1.0) * _cse2);
  vec2 _v6 = vec2(_gv0, _cse3);
  float _v7 = length(_v6);
  float _v8 = fract((0.25 - (atan(_cse3, _gv0) / 6.283185307179586)));
  float _v9 = (2.0 / U.resolution.y);
  float _v10 = (1.0 - _smoothstep_f32((_v9 * 1.5), (_v9 * 3.0), (abs((_v7 - 0.82)) - 0.012)));
  float _v11 = ((-abs((fract((_v8 * 12.0)) - 0.5))) + 0.5);
  float _v12 = (((1.0 - smoothstep(0.0, 0.035, _v11)) * smoothstep(0.62, 0.66, _v7)) * (1.0 - smoothstep(0.78, 0.8, _v7)));
  float _v13 = fract(((_v3 - _v8) + 1.0));
  float _v14 = (((1.0 - smoothstep(0.0, 0.006, min(_v13, (1.0 - _v13)))) * step(_v7, 0.6)) * smoothstep(0.05, 0.1, _v7));
  float _v15 = ((exp((_v13 * -5.0)) * 0.35) * step(_v7, 0.58));
  float _v16 = (1.0 - _smoothstep_f32((_v9 * 2.0), (_v9 * 5.0), _v7));
  vec3 _v17 = mix(vec3(0.03, 0.045, 0.08), vec3(0.05, 0.075, 0.12), _v7);
  _ret = vec4((((((_v17 + (vec3(0.85, 0.9, 1.0) * (_v10 * 0.35))) + (vec3(0.8, 0.85, 0.95) * (_v12 * 0.5))) + (vec3(1.0, 0.72, 0.2) * _v14)) + (vec3(1.0, 0.6, 0.15) * _v15)) + (vec3(1.0, 0.85, 0.5) * _v16)), 1.0);
}
