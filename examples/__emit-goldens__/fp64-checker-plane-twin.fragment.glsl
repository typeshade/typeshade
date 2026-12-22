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
  float span = pow(10.0, (-u.zoom_exp));
  float half_ = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float sx = (half_ - mix(1.0, 0.0, _cse0));
  float dx = ((sx - 0.5) * span);
  float dy = (((uv.y - 0.5) * span) * ((u.resolution.y / u.resolution.x) * 2.0));
  bool isF32 = (_cse0 || (u.fp64 < 0.5));
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 px = df64_add(_cse1, vec2(dx, 0.0), _fp64_g);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  vec2 py = df64_add(_cse2, vec2(dy, 0.0), _fp64_g);
  float par64 = df64_narrow(df64_fract((df64_add(df64_floor(px, _fp64_g), df64_floor(py, _fp64_g), _fp64_g) * 0.5), _fp64_g));
  float _cse4 = uintBitsToFloat(floatBitsToUint(0.0));
  vec2 _cse3 = vec2(_cse4, _cse4);
  float fx64 = df64_narrow(df64_fract(df64_add(px, _cse3, _fp64_g), _fp64_g));
  float fy64 = df64_narrow(df64_fract(df64_add(py, _cse3, _fp64_g), _fp64_g));
  float px32 = (df64_narrow(_cse1) + dx);
  float py32 = (df64_narrow(_cse2) + dy);
  float par32 = fract(((floor(px32) + floor(py32)) * 0.5));
  float fx32 = fract(px32);
  float fy32 = fract(py32);
  float par = mix(par64, par32, isF32);
  float fx = mix(fx64, fx32, isF32);
  float fy = mix(fy64, fy32, isF32);
  float chk = step(0.25, par);
  float edge = min(min(fx, (1.0 - fx)), min(fy, (1.0 - fy)));
  float pixw = (span / (u.resolution.x * 0.5));
  float line = _smoothstep_f32(0.0, ((pixw * 1.5) + 1e-9), edge);
  vec3 ivory = vec3(0.93, 0.9, 0.82);
  vec3 slate = vec3(0.23, 0.29, 0.36);
  vec3 rgb = (mix(ivory, slate, chk) * mix(0.35, 1.0, line));
  _ret = vec4(rgb, 1.0);
}
