#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  vec2 resolution;
  float half_width;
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

vec2 df64_twoSqrInRange(float a, float _fp64_g) {
  float _v0 = (a * a);
  vec2 _v1 = df64_split(a, _fp64_g);
  float _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2(_v0, _v2);
}

vec2 df64_sqr(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqrInRange(a.x, _fp64_g);
  vec2 _v1 = df64_quickTwoSum(_v0.x, (_v0.y + ((a.x * a.y) * 2.0)), _fp64_g);
  return mix(vec2((_v0.x * 2.0), 0.0), _v1, bvec2(((floatBitsToUint(_v1.x) & 2147483647u) < 2139095040u)));
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  float _v0 = u.half_width;
  float _v1 = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float _v2 = (_v1 - mix(1.0, 0.0, _cse0));
  float _gv0 = (_v2 - 0.5);
  float _v3 = (_gv0 * (_v0 * 2.0));
  bool _v4 = (_cse0 || (u.fp64 < 0.5));
  vec2 _cse1 = vec2(1.0, 0.0);
  vec2 _v5 = df64_add(_cse1, vec2(_v3, 0.0), _fp64_g);
  vec2 _v6 = df64_sqr(_v5, _fp64_g);
  vec2 _v7 = df64_mul(_v6, _v5, _fp64_g);
  vec2 _v8 = df64_sqr(_v6, _fp64_g);
  vec2 _v9 = df64_mul(_v8, _v5, _fp64_g);
  vec2 _v10 = df64_sqr(_v7, _fp64_g);
  vec2 _v11 = df64_product(_v10, _v5, _fp64_g);
  vec2 _cse2 = vec2(7.0, 0.0);
  vec2 _cse3 = vec2(21.0, 0.0);
  vec2 _cse4 = vec2(35.0, 0.0);
  float _v12 = df64_narrow(df64_difference(df64_sum(df64_difference(df64_sum(df64_difference(df64_sum(df64_difference(_v11, df64_product(_v10, _cse2, _fp64_g), _fp64_g), df64_product(_v9, _cse3, _fp64_g), _fp64_g), df64_product(_v8, _cse4, _fp64_g), _fp64_g), df64_product(_v7, _cse4, _fp64_g), _fp64_g), df64_product(_v6, _cse3, _fp64_g), _fp64_g), df64_product(_v5, _cse2, _fp64_g), _fp64_g), _cse1, _fp64_g));
  float _v13 = (1.0 + _v3);
  float _v14 = (_v13 * _v13);
  float _v15 = (_v14 * _v13);
  float _v16 = (_v14 * _v14);
  float _v17 = (_v16 * _v13);
  float _v18 = (_v15 * _v15);
  float _v19 = (_v18 * _v13);
  float _v20 = (((((((_v19 - (_v18 * 7.0)) + (_v17 * 21.0)) - (_v16 * 35.0)) + (_v15 * 35.0)) - (_v14 * 21.0)) + (_v13 * 7.0)) - 1.0);
  float _v21 = mix(_v12, _v20, _v4);
  float _v22 = ((sign(_v0) * pow(abs(_v0), 7.0)) * 1.3);
  float _v23 = (_v21 / _v22);
  float _v24 = (_v3 * _v3);
  float _v25 = ((((_v24 * _v24) * _v24) * _v3) / _v22);
  float _v26 = ((uv.y - 0.5) * 2.0);
  float _v27 = (2.0 / u.resolution.y);
  float _v28 = fract((_v2 * 10.0));
  float _v29 = fract(((_v26 + 1.0) * 5.0));
  float _v30 = min(_v28, (1.0 - _v28));
  float _v31 = min(_v29, (1.0 - _v29));
  float _v32 = (30.0 / u.resolution.x);
  float _v33 = (15.0 / u.resolution.y);
  float _v34 = ((1.0 - _smoothstep_f32(0.0, _v32, _v30)) + (1.0 - _smoothstep_f32(0.0, _v33, _v31)));
  vec3 _v35 = mix(vec3(0.96, 0.94, 0.88), vec3(0.72, 0.78, 0.86), (min(_v34, 1.0) * 0.45));
  float _v36 = step(_v26, _v23);
  vec3 _v37 = mix(_v35, vec3(0.62, 0.74, 0.9), (_v36 * 0.5));
  float _v38 = (1.0 - _smoothstep_f32((_v27 * 1.2), (_v27 * 3.0), abs((_v23 - _v26))));
  vec3 _v39 = mix(_v37, vec3(0.13, 0.16, 0.3), (_v38 * 0.85));
  float _v40 = (1.0 - _smoothstep_f32((_v27 * 0.8), (_v27 * 2.2), abs((_v25 - _v26))));
  vec3 _v41 = mix(_v39, vec3(0.8, 0.25, 0.2), (_v40 * 0.65));
  float _lc0 = (_v27 * 1.5);
  float _v42 = min(_smoothstep_f32(0.0, _lc0, abs(_v26)), _smoothstep_f32(0.0, _lc0, (abs(_gv0) * 2.0)));
  vec3 _v43 = mix(vec3(0.35, 0.33, 0.3), _v41, _v42);
  _ret = vec4(_v43, 1.0);
}
