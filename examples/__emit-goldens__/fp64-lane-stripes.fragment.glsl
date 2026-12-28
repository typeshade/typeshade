#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  vec2 origin;
  float span;
};

struct DF64Vec3 {
  vec3 hi;
  vec3 lo;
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

vec2 df64_split(float a, float _fp64_g) {
  float _v0 = uintBitsToFloat((floatBitsToUint(a) & 4294963200u));
  float _v1 = ((a * _fp64_g) - _v0);
  return vec2(_v0, _v1);
}

float df64_lessPair(float a, vec2 b, float _fp64_g) {
  return (((a - b.x) * _fp64_g) - b.y);
}

vec2 df64_div(vec2 a, vec2 b, float _fp64_g) {
  uint _v0 = max(min((floatBitsToUint(a.x) & 2139095040u), 2122317824u), 8388608u);
  uint _v1 = max(min((floatBitsToUint(b.x) & 2139095040u), 2122317824u), 8388608u);
  uint _v2 = (2130706432u - _v1);
  uint _v3 = (_v0 + _v2);
  uint _v4 = ((_v3 >> 1u) & 2139095040u);
  uint _v5 = (2130706432u - _v0);
  float _v6 = uintBitsToFloat(_v4);
  float _v7 = uintBitsToFloat((_v3 - _v4));
  vec2 _v8 = (a * uintBitsToFloat(_v5));
  vec2 _v9 = (b * uintBitsToFloat(_v2));
  float _v10 = (_fp64_g / _v9.x);
  vec2 _v11 = df64_split(_v9.x, _fp64_g);
  float _v12 = (_v8.x * _v10);
  float _v13 = (_v12 * _v9.x);
  vec2 _v14 = df64_split(_v12, _fp64_g);
  float _v15 = (((((_v14.x * _v11.x) - _v13) + (_v14.x * _v11.y)) + (_v14.y * _v11.x)) + (_v14.y * _v11.y));
  vec2 _v17 = df64_twoSum(((_v8.x - _v13) * _fp64_g), (-_v15), _fp64_g);
  float _v18 = ((_v12 + ((_v17.x + (_v8.y - (_v12 * _v9.y))) * _v10)) * _fp64_g);
  float _v19 = ((_v18 - _v12) * _fp64_g);
  vec2 _v20 = df64_twoSum(_v17.x, (_v8.y - (_v18 * _v9.y)), _fp64_g);
  float _v21 = ((((_v20.x - (_v19 * _v11.x)) * _fp64_g) - (_v19 * _v11.y)) * _fp64_g);
  float _v22 = (_v17.y + _v20.y);
  float _v23 = ((_v21 + _v22) * _v10);
  float _v24 = (_v23 * _v9.x);
  vec2 _v25 = df64_split(_v23, _fp64_g);
  float _v26 = (((((_v25.x * _v11.x) - _v24) + (_v25.x * _v11.y)) + (_v25.y * _v11.x)) + (_v25.y * _v11.y));
  vec2 _v27 = ((df64_quickTwoSum(_v18, (_v23 + (((df64_lessPair(_v21, vec2(_v24, _v26), _fp64_g) + _v22) - (_v23 * _v9.y)) * _v10)), _fp64_g) * _v6) * _v7);
  return mix(vec2((((_v12 * 2.0) * _v6) * _v7), 0.0), _v27, bvec2(((floatBitsToUint(_v27.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_fract(vec2 a, float _fp64_g) {
  float _v0 = floor(a.x);
  bool _v1 = (_v0 == a.x);
  float _v2 = mix(a.x, a.y, _v1);
  float _v3 = mix(_v0, floor(a.y), _v1);
  vec2 _v4 = df64_quickTwoSum((-_v3), _v2, _fp64_g);
  return df64_quickTwoSum(_v4.x, (_v4.y + mix(a.y, (a.x - _v0), _v1)), _fp64_g);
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

float df64_awayFromTie(float whole, float x, float below) {
  return mix(whole, (floor(x) + mix(0.0, 1.0, (below > 0.0))), ((abs((whole - x)) == 0.5) && (below != 0.0)));
}

vec2 df64_round(vec2 a, float _fp64_g) {
  float _v0 = roundEven(a.x);
  vec2 _sel1;
  if (((_v0 == a.x) && ((floatBitsToUint(_v0) & 2147483647u) < 2139095040u))) {
    _sel1 = df64_quickTwoSum(_v0, roundEven(a.y), _fp64_g);
  } else {
    _sel1 = vec2(df64_awayFromTie(_v0, a.x, a.y), 0.0);
  }
  return _sel1;
}

vec3 df64_v3_narrow(DF64Vec3 a) {
  return (a.hi + a.lo);
}

DF64Vec3 df64_v3_of111(vec2 p0, vec2 p1, vec2 p2) {
  return DF64Vec3(vec3(p0.x, p1.x, p2.x), vec3(p0.y, p1.y, p2.y));
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  vec2 origin = df64_mul(u.origin, vec2(2.5, 0.0), _fp64_g);
  float offset = (u.span * (uv.x - 0.5));
  vec2 _gv0 = df64_add(origin, vec2(offset, 0.0), _fp64_g);
  vec2 _i0_stripe = vec2(0.125, 0.0);
  vec2 _i0ret = df64_fract(df64_div(_gv0, _i0_stripe, _fp64_g), _fp64_g);
  DF64Vec3 p = df64_v3_of111(_gv0, df64_round(origin, _fp64_g), _i0ret);
  vec3 narrowed = df64_v3_narrow(p);
  float flat_ = fract((df64_narrow(_gv0) * 8.0));
  float _sel0;
  if ((uv.x < 0.5)) {
    _sel0 = flat_;
  } else {
    _sel0 = df64_narrow(vec2(p.hi.z, p.lo.z));
  }
  float shade = _sel0;
  float drift = abs((narrowed.z - flat_));
  _ret = vec4(shade, drift, fract((narrowed.y * 0.5)), 1.0);
}
