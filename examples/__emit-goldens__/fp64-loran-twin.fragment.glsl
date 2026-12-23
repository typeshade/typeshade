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

vec2 df64_sub(vec2 a, vec2 b, float _fp64_g) {
  return df64_add(a, (-b), _fp64_g);
}

vec2 df64_split(float a, float _fp64_g) {
  float _v0 = uintBitsToFloat((floatBitsToUint(a) & 4294963200u));
  float _v1 = ((a * _fp64_g) - _v0);
  return vec2(_v0, _v1);
}

vec2 df64_twoSqrInRange(float a, float _fp64_g) {
  float _v0 = (a * a);
  vec2 _v1 = df64_split(a, _fp64_g);
  float _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2(_v0, _v2);
}

float df64_lessPair(float a, vec2 b, float _fp64_g) {
  return (((a - b.x) * _fp64_g) - b.y);
}

vec2 df64_twoProdInRange(float a, float b, float _fp64_g) {
  float _v0 = (a * b);
  vec2 _v1 = df64_split(a, _fp64_g);
  vec2 _v2 = df64_split(b, _fp64_g);
  float _v3 = (((((_v1.x * _v2.x) - _v0) + (_v1.x * _v2.y)) + (_v1.y * _v2.x)) + (_v1.y * _v2.y));
  return vec2(_v0, _v3);
}

vec2 df64_sqrt(vec2 a, float _fp64_g) {
  uint _v0 = (min((floatBitsToUint(abs(a.x)) >> 24u), 126u) << 24u);
  uint _v1 = (_v0 >> 1u);
  float _v2 = uintBitsToFloat((2122317824u - _v0));
  vec2 _v3 = (a * _v2);
  float _v4 = inversesqrt(_v3.x);
  float _v5 = (_v4 * 0.5);
  float _v6 = (_v3.x * _v4);
  bool _cse0 = (a.x == 0.0);
  bool _guard0 = (_cse0 == false);
  vec2 _v7 = vec2(0.0);
  if (_guard0) {
    _v7 = df64_twoSqrInRange(_v6, _fp64_g);
  }
  vec2 _v8 = vec2(0.0);
  if (_guard0) {
    _v8 = df64_twoSum(((_v3.x - _v7.x) * _fp64_g), (-_v7.y), _fp64_g);
  }
  vec2 _v9 = vec2(0.0);
  if (_guard0) {
    _v9 = df64_twoSum(_v8.x, _v3.y, _fp64_g);
  }
  float _v10 = 0.0;
  if (_guard0) {
    _v10 = (_v8.y + _v9.y);
  }
  float _v11 = 0.0;
  if (_guard0) {
    _v11 = ((_v9.x + _v10) * _v5);
  }
  vec2 _v12 = vec2(0.0);
  if (_guard0) {
    _v12 = (df64_quickTwoSum(_v6, (_v11 + (((df64_lessPair(_v9.x, df64_twoProdInRange((_v6 * 2.0), _v11, _fp64_g), _fp64_g) + _v10) - (_v11 * _v11)) * _v5)), _fp64_g) * uintBitsToFloat((_v1 + 536870912u)));
  }
  vec2 _sel0;
  if (_cse0) {
    _sel0 = a;
  } else {
    _sel0 = mix(vec2(mix(_v6, a.x, (a.x > 0.0)), 0.0), _v12, bvec2(((floatBitsToUint(_v12.x) & 2147483647u) < 2139095040u)));
  }
  return _sel0;
}

DF64Vec2 df64_v2_split(vec2 a, float _fp64_g) {
  vec2 _v0 = uintBitsToFloat((floatBitsToUint(a) & uvec2(4294963200u)));
  vec2 _v1 = ((a * _fp64_g) - _v0);
  return DF64Vec2(_v0, _v1);
}

DF64Vec2 df64_v2_twoProdInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = (a * b);
  vec2 _v1 = df64_v2_split(a, _fp64_g).lo;
  vec2 _v2 = df64_v2_split(b, _fp64_g).lo;
  vec2 _v3 = (a - _v1);
  vec2 _v4 = (b - _v2);
  vec2 _v5 = (((((_v3 * _v4) - _v0) + (_v3 * _v2)) + (_v1 * _v4)) + (_v1 * _v2));
  return DF64Vec2(_v0, _v5);
}

vec2 df64_v2_dot(DF64Vec2 a, DF64Vec2 b, float _fp64_g) {
  DF64Vec2 _v0 = df64_v2_twoProdInRange(a.hi, b.hi, _fp64_g);
  vec2 _v1 = ((_v0.lo + (((a.hi * b.lo) + (a.lo * b.hi)) * _fp64_g)) * _fp64_g);
  vec2 _v2 = df64_twoSum(_v0.hi.x, _v0.hi.y, _fp64_g);
  float _v3 = (_v1.x + (_v2.y + _v1.y));
  vec2 _v4 = df64_twoSum(_v2.x, _v3, _fp64_g);
  return mix(vec2((_v2.x * 2.0), 0.0), _v4, bvec2(((floatBitsToUint(_v4.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_v2_length(DF64Vec2 a, float _fp64_g) {
  uint _v0 = max(min((floatBitsToUint(max(abs(a.hi.x), abs(a.hi.y))) & 2139095040u), 2122317824u), 8388608u);
  uint _v1 = (2130706432u - _v0);
  float _v2 = uintBitsToFloat(_v1);
  float _v3 = uintBitsToFloat(_v0);
  DF64Vec2 _v4 = DF64Vec2((a.hi * _v2), (a.lo * _v2));
  vec2 _v5 = (df64_sqrt(df64_v2_dot(_v4, _v4, _fp64_g), _fp64_g) * _v3);
  return mix(vec2(_v5.x, 0.0), _v5, bvec2(((floatBitsToUint(_v5.x) & 2147483647u) < 2139095040u)));
}

DF64Vec2 df64_v2_of11(vec2 p0, vec2 p1) {
  return DF64Vec2(vec2(p0.x, p1.x), vec2(p0.y, p1.y));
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

DF64Vec2 df64_v2_addInRange(DF64Vec2 a, DF64Vec2 b, float _fp64_g) {
  DF64Vec2 _v0 = df64_v2_twoSum(a.hi, b.hi, _fp64_g);
  DF64Vec2 _v1 = df64_v2_twoSum(a.lo, b.lo, _fp64_g);
  DF64Vec2 _v2 = df64_v2_quickTwoSum(_v0.hi, (_v0.lo + _v1.hi), _fp64_g);
  return df64_v2_quickTwoSum(_v2.hi, (_v2.lo + _v1.lo), _fp64_g);
}

DF64Vec2 df64_v2_settle(DF64Vec2 a, float _fp64_g) {
  vec2 _cse0 = vec2(uintBitsToFloat(floatBitsToUint(0.0)));
  DF64Vec2 _v0 = df64_v2_addInRange(a, DF64Vec2(_cse0, _cse0), _fp64_g);
  bvec2 _v1 = lessThan((floatBitsToUint(_v0.hi) & uvec2(2147483647u)), uvec2(2139095040u));
  return DF64Vec2(mix(a.hi, _v0.hi, _v1), mix(vec2(0.0), _v0.lo, _v1));
}

DF64Vec2 df64_v2_add(DF64Vec2 a, DF64Vec2 b, float _fp64_g) {
  DF64Vec2 _v0 = df64_v2_addInRange(a, b, _fp64_g);
  bvec2 _v1 = lessThan((floatBitsToUint(_v0.hi) & uvec2(2147483647u)), uvec2(2139095040u));
  return DF64Vec2(mix(((a.hi + b.hi) * 1.0000001192092896), _v0.hi, _v1), mix(vec2(0.0), _v0.lo, _v1));
}

DF64Vec2 df64_v2_sub(DF64Vec2 a, DF64Vec2 b, float _fp64_g) {
  return df64_v2_add(a, DF64Vec2((-b.hi), (-b.lo)), _fp64_g);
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
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  DF64Vec2 pos = df64_v2_of11(df64_add(_cse1, vec2(dx, 0.0), _fp64_g), df64_add(_cse2, vec2(dy, 0.0), _fp64_g));
  vec2 d1 = df64_v2_length(df64_v2_sub(pos, df64_v2_settle(u.st_a, _fp64_g), _fp64_g), _fp64_g);
  vec2 d2 = df64_v2_length(df64_v2_sub(pos, df64_v2_settle(u.st_b, _fp64_g), _fp64_g), _fp64_g);
  float th64 = df64_narrow(df64_fract((df64_sub(d1, d2, _fp64_g) * 0.25), _fp64_g));
  float te64 = df64_narrow(df64_fract((df64_add(d1, d2, _fp64_g) * 0.0625), _fp64_g));
  vec2 pos32 = vec2((df64_narrow(_cse1) + dx), (df64_narrow(_cse2) + dy));
  float d1f = length((pos32 - vec2(df64_narrow(vec2(u.st_a.hi.x, u.st_a.lo.x)), df64_narrow(vec2(u.st_a.hi.y, u.st_a.lo.y)))));
  float d2f = length((pos32 - vec2(df64_narrow(vec2(u.st_b.hi.x, u.st_b.lo.x)), df64_narrow(vec2(u.st_b.hi.y, u.st_b.lo.y)))));
  float th32 = fract(((d1f - d2f) * 0.25));
  float te32 = fract(((d1f + d2f) * 0.0625));
  float th = mix(th64, th32, isF32);
  float te = mix(te64, te32, isF32);
  float dh = min(th, (1.0 - th));
  float de = min(te, (1.0 - te));
  float aaH = ((fwidth(dh) * 1.2) + 0.0001);
  float aaE = ((fwidth(de) * 1.2) + 0.0001);
  float lineH = (1.0 - _smoothstep_f32(0.0, aaH, dh));
  float lineE = (1.0 - _smoothstep_f32(0.0, aaE, de));
  vec3 sea = mix(vec3(0.02, 0.07, 0.13), vec3(0.04, 0.12, 0.2), uv.y);
  vec3 rgb = (((sea + (vec3(0.0, 0.06, 0.08) * th)) + (vec3(0.25, 0.95, 0.95) * (lineH * 0.9))) + (vec3(0.95, 0.7, 0.25) * (lineE * 0.35)));
  _ret = vec4(rgb, 1.0);
}
