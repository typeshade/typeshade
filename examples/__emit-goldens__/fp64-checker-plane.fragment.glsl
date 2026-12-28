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

vec2 df64_floor(vec2 a, float _fp64_g) {
  float _v0 = floor(a.x);
  vec2 _sel0;
  if (((_v0 == a.x) && ((floatBitsToUint(_v0) & 2147483647u) < 2139095040u))) {
    _sel0 = df64_quickTwoSum(_v0, floor(a.y), _fp64_g);
  } else {
    _sel0 = vec2(_v0, 0.0);
  }
  return _sel0;
}

vec2 df64_fract(vec2 a, float _fp64_g) {
  float _v0 = floor(a.x);
  bool _v1 = (_v0 == a.x);
  float _v2 = mix(a.x, a.y, _v1);
  float _v3 = mix(_v0, floor(a.y), _v1);
  vec2 _v4 = df64_quickTwoSum((-_v3), _v2, _fp64_g);
  return df64_quickTwoSum(_v4.x, (_v4.y + mix(a.y, (a.x - _v0), _v1)), _fp64_g);
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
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
  vec2 _v6 = df64_add(_cse1, vec2(_v3, 0.0), _fp64_g);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  vec2 _v7 = df64_add(_cse2, vec2(_v4, 0.0), _fp64_g);
  float _v8 = df64_narrow(df64_fract((df64_add(df64_floor(_v6, _fp64_g), df64_floor(_v7, _fp64_g), _fp64_g) * 0.5), _fp64_g));
  float _v9 = df64_narrow(df64_fract(_v6, _fp64_g));
  float _v10 = df64_narrow(df64_fract(_v7, _fp64_g));
  float _v11 = (df64_narrow(_cse1) + _v3);
  float _v12 = (df64_narrow(_cse2) + _v4);
  float _v13 = fract(((floor(_v11) + floor(_v12)) * 0.5));
  float _v14 = fract(_v11);
  float _v15 = fract(_v12);
  float _v16 = mix(_v8, _v13, _v5);
  float _v17 = mix(_v9, _v14, _v5);
  float _v18 = mix(_v10, _v15, _v5);
  float _v19 = step(0.25, _v16);
  float _v20 = min(min(_v17, (1.0 - _v17)), min(_v18, (1.0 - _v18)));
  float _v21 = (_v0 / (u.resolution.x * 0.5));
  float _v22 = _smoothstep_f32(0.0, ((_v21 * 1.5) + 1e-9), _v20);
  _ret = vec4((mix(vec3(0.93, 0.9, 0.82), vec3(0.23, 0.29, 0.36), _v19) * mix(0.35, 1.0, _v22)), 1.0);
}
