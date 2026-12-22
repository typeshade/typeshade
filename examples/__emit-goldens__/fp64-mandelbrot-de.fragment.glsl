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

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}

vec2 df64_split(float a, float _fp64_g) {
  float _v0 = uintBitsToFloat((floatBitsToUint(a) & 4294963200u));
  float _v1 = ((a * _fp64_g) - _v0);
  return vec2(_v0, _v1);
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

vec2 df64_product(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  return vec2(_v0.x, ((_v0.y + (((a.x * b.y) + (a.y * b.x)) * _fp64_g)) * _fp64_g));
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
  float _v5 = 0.0;
  float _v6 = 1.0;
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    float _v7 = (df64_narrow(_cse1) + _v3);
    float _v8 = (df64_narrow(_cse2) + _v4);
    float _v9 = 0.0;
    float _v10 = 0.0;
    float _v11 = 0.0;
    float _v12 = 0.0;
    for (uint _v13 = 0u; (_v13 < 160u); _v13 = (_v13 + 1u)) {
      float _gv1 = (_v9 * _v9);
      float _gv2 = (_v10 * _v10);
      if (((_gv1 + _gv2) <= 1000000.0)) {
        float _v14 = ((((_v9 * _v11) - (_v10 * _v12)) * 2.0) + 1.0);
        _v12 = (((_v9 * _v12) + (_v10 * _v11)) * 2.0);
        _v11 = _v14;
        float _v15 = ((_gv1 - _gv2) + _v7);
        _v10 = (((_v9 * _v10) * 2.0) + _v8);
        _v9 = _v15;
      }
    }
    _v5 = ((_v9 * _v9) + (_v10 * _v10));
    _v6 = ((_v11 * _v11) + (_v12 * _v12));
  } else {
    vec2 _v16 = df64_add(_cse1, vec2(_v3, 0.0), _fp64_g);
    vec2 _v17 = df64_add(_cse2, vec2(_v4, 0.0), _fp64_g);
    vec2 _cse3 = vec2(0.0, 0.0);
    vec2 _v18 = _cse3;
    vec2 _v19 = _cse3;
    float _v20 = 0.0;
    float _v21 = 0.0;
    for (uint _v22 = 0u; (_v22 < 160u); _v22 = (_v22 + 1u)) {
      vec2 _gv3 = df64_square(_v18, _fp64_g);
      vec2 _gv4 = df64_square(_v19, _fp64_g);
      if ((df64_narrow(df64_sum(_gv3, _gv4, _fp64_g)) <= 1000000.0)) {
        float _v23 = df64_narrow(_v18);
        float _v24 = df64_narrow(_v19);
        float _v25 = ((((_v23 * _v20) - (_v24 * _v21)) * 2.0) + 1.0);
        _v21 = (((_v23 * _v21) + (_v24 * _v20)) * 2.0);
        _v20 = _v25;
        vec2 _v26 = df64_sum(df64_difference(_gv3, _gv4, _fp64_g), _v16, _fp64_g);
        _v19 = df64_sum((df64_product(_v18, _v19, _fp64_g) * 2.0), _v17, _fp64_g);
        _v18 = _v26;
      }
    }
    _v5 = df64_narrow(df64_sum(df64_square(_v18, _fp64_g), df64_square(_v19, _fp64_g), _fp64_g));
    _v6 = ((_v20 * _v20) + (_v21 * _v21));
  }
  float _v27 = sqrt(max(_v5, 1.0));
  float _v28 = (((_v27 * log(_v27)) * 0.5) / sqrt(max(_v6, 1e-30)));
  float _v29 = min((_v28 / (_v0 * 0.012)), 40.0);
  float _v30 = mix(0.0, 1.0, (_v5 > 1000000.0));
  float _gv0 = (-_v29);
  float _v31 = (exp((_gv0 * 1.2)) * _v30);
  float _v32 = (exp((_gv0 * 0.25)) * _v30);
  _ret = vec4(((vec3(0.02, 0.03, 0.08) + (vec3(0.12, 0.2, 0.42) * _v32)) + (vec3(1.0, 0.85, 0.45) * _v31)), 1.0);
}
