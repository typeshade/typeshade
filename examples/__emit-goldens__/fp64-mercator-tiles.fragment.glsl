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
  float tile_z;
  float fp64;
};
layout(std140) uniform u_block_ {
  Uniforms u;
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
  float _licm0 = u.tile_z;
  float _v0 = 1.0;
  for (uint _v1 = 0u; (float(_v1) < _licm0); _v1 = (_v1 + 1u)) {
    _v0 = (_v0 * 2.0);
  }
  float _v2 = (3.0 / _v0);
  float _v3 = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float _v4 = (_v3 - mix(1.0, 0.0, _cse0));
  float _v5 = ((_v4 - 0.5) * _v2);
  float _v6 = (((uv.y - 0.5) * _v2) * ((u.resolution.y / u.resolution.x) * 2.0));
  bool _v7 = (_cse0 || (u.fp64 < 0.5));
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _gv0 = vec2(_v0, 0.0);
  vec2 _v8 = df64_mul(df64_add(_cse1, vec2(_v5, 0.0), _fp64_g), _gv0, _fp64_g);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  vec2 _v9 = df64_mul(df64_add(_cse2, vec2(_v6, 0.0), _fp64_g), _gv0, _fp64_g);
  vec2 _gv1 = df64_floor(_v8, _fp64_g);
  float _v10 = df64_narrow(_gv1);
  vec2 _gv2 = df64_floor(_v9, _fp64_g);
  float _v11 = df64_narrow(_gv2);
  float _cse4 = uintBitsToFloat(floatBitsToUint(0.0));
  vec2 _cse3 = vec2(_cse4, _cse4);
  float _v12 = df64_narrow(df64_fract(df64_add(_v8, _cse3, _fp64_g), _fp64_g));
  float _v13 = df64_narrow(df64_fract(df64_add(_v9, _cse3, _fp64_g), _fp64_g));
  float _v14 = (df64_narrow(df64_fract((df64_add(_gv1, _gv2, _fp64_g) * 0.5), _fp64_g)) * 2.0);
  float _v15 = ((df64_narrow(_cse1) + _v5) * _v0);
  float _v16 = ((df64_narrow(_cse2) + _v6) * _v0);
  float _v17 = floor(_v15);
  float _v18 = floor(_v16);
  float _v19 = fract(_v15);
  float _v20 = fract(_v16);
  float _v21 = (fract(((_v17 + _v18) * 0.5)) * 2.0);
  float _v22 = mix(_v10, _v17, _v7);
  float _v23 = mix(_v11, _v18, _v7);
  float _v24 = mix(_v12, _v19, _v7);
  float _v25 = mix(_v13, _v20, _v7);
  float _v26 = mix(_v14, _v21, _v7);
  float _v27 = fract((sin(dot(vec2(_v22, _v23), vec2(127.1, 311.7))) * 43758.5453));
  vec3 _v28 = (mix(vec3(0.78, 0.84, 0.88), vec3(0.9, 0.87, 0.78), _v27) * mix(0.88, 1.0, _v26));
  float _v29 = mix(0.92, 1.05, ((_v24 * 0.6) + (_v25 * 0.4)));
  float _v30 = min(min(_v24, (1.0 - _v24)), min(_v25, (1.0 - _v25)));
  float _v31 = (3.0 / (u.resolution.x * 0.5));
  float _v32 = _smoothstep_f32(0.0, ((_v31 * 1.6) + 1e-9), _v30);
  float _v33 = step(_v30, (_v31 * 6.0));
  _ret = vec4((((_v28 * _v29) * mix(0.45, 1.0, _v32)) - (vec3(0.05, 0.04, 0.02) * _v33)), 1.0);
}
