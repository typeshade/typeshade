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
  float w = u.half_width;
  float halfUv = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float sx = (halfUv - mix(1.0, 0.0, _cse0));
  float _gv0 = (sx - 0.5);
  float d = (_gv0 * (w * 2.0));
  bool isF32 = (_cse0 || (u.fp64 < 0.5));
  vec2 _cse1 = vec2(1.0, 0.0);
  vec2 xd = df64_add(_cse1, vec2(d, 0.0), _fp64_g);
  vec2 x2 = df64_sqr(xd, _fp64_g);
  vec2 x3 = df64_mul(x2, xd, _fp64_g);
  vec2 x4 = df64_sqr(x2, _fp64_g);
  vec2 x5 = df64_mul(x4, xd, _fp64_g);
  vec2 x6 = df64_sqr(x3, _fp64_g);
  vec2 x7 = df64_product(x6, xd, _fp64_g);
  vec2 _cse2 = vec2(7.0, 0.0);
  vec2 _cse3 = vec2(21.0, 0.0);
  vec2 _cse4 = vec2(35.0, 0.0);
  float p64 = df64_narrow(df64_difference(df64_sum(df64_difference(df64_sum(df64_difference(df64_sum(df64_difference(x7, df64_product(x6, _cse2, _fp64_g), _fp64_g), df64_product(x5, _cse3, _fp64_g), _fp64_g), df64_product(x4, _cse4, _fp64_g), _fp64_g), df64_product(x3, _cse4, _fp64_g), _fp64_g), df64_product(x2, _cse3, _fp64_g), _fp64_g), df64_product(xd, _cse2, _fp64_g), _fp64_g), _cse1, _fp64_g));
  float xf = (1.0 + d);
  float f2 = (xf * xf);
  float f3 = (f2 * xf);
  float f4 = (f2 * f2);
  float f5 = (f4 * xf);
  float f6 = (f3 * f3);
  float f7 = (f6 * xf);
  float p32 = (((((((f7 - (f6 * 7.0)) + (f5 * 21.0)) - (f4 * 35.0)) + (f3 * 35.0)) - (f2 * 21.0)) + (xf * 7.0)) - 1.0);
  float pv = mix(p64, p32, isF32);
  float yscale = ((sign(w) * pow(abs(w), 7.0)) * 1.3);
  float v = (pv / yscale);
  float d2 = (d * d);
  float truth = ((((d2 * d2) * d2) * d) / yscale);
  float py = ((uv.y - 0.5) * 2.0);
  float px = (2.0 / u.resolution.y);
  float gxf = fract((sx * 10.0));
  float gyf = fract(((py + 1.0) * 5.0));
  float dgx = min(gxf, (1.0 - gxf));
  float dgy = min(gyf, (1.0 - gyf));
  float aaCx = (30.0 / u.resolution.x);
  float aaCy = (15.0 / u.resolution.y);
  float grid = ((1.0 - _smoothstep_f32(0.0, aaCx, dgx)) + (1.0 - _smoothstep_f32(0.0, aaCy, dgy)));
  vec3 paper = vec3(0.96, 0.94, 0.88);
  vec3 rgb0 = mix(paper, vec3(0.72, 0.78, 0.86), (min(grid, 1.0) * 0.45));
  float fill = step(py, v);
  vec3 rgb1 = mix(rgb0, vec3(0.62, 0.74, 0.9), (fill * 0.5));
  float ink = (1.0 - _smoothstep_f32((px * 1.2), (px * 3.0), abs((v - py))));
  vec3 rgb2 = mix(rgb1, vec3(0.13, 0.16, 0.3), (ink * 0.85));
  float refLine = (1.0 - _smoothstep_f32((px * 0.8), (px * 2.2), abs((truth - py))));
  vec3 rgb3 = mix(rgb2, vec3(0.8, 0.25, 0.2), (refLine * 0.65));
  float _lc0 = (px * 1.5);
  float axis = min(_smoothstep_f32(0.0, _lc0, abs(py)), _smoothstep_f32(0.0, _lc0, (abs(_gv0) * 2.0)));
  vec3 rgb = mix(vec3(0.35, 0.33, 0.3), rgb3, axis);
  _ret = vec4(rgb, 1.0);
}
