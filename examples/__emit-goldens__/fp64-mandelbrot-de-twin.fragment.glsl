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

vec2 df64_split(float a, float _fp64_g) {
  float _v0 = uintBitsToFloat((floatBitsToUint(a) & 4294963200u));
  float _v1 = ((a * _fp64_g) - _v0);
  return vec2(_v0, _v1);
}

vec2 df64_twoProdInRange(float a, float b, float _fp64_g) {
  float _v0 = (a * b);
  vec2 _v1 = df64_split(a, _fp64_g);
  vec2 _v2 = df64_split(b, _fp64_g);
  float _v3 = (((((_v1.x * _v2.x) - _v0) + (_v1.x * _v2.y)) + (_v1.y * _v2.x)) + (_v1.y * _v2.y));
  return vec2(_v0, _v3);
}

vec2 df64_twoProd(float a, float b, float _fp64_g) {
  bool _v0 = (abs(a) < 1.1641532182693481e-10);
  bool _v1 = (abs(b) < 1.1641532182693481e-10);
  float _v2 = (mix(1.0, 2.3283064365386963e-10, _v0) * mix(1.0, 2.3283064365386963e-10, _v1));
  return (df64_twoProdInRange((a * mix(1.0, 4294967296.0, _v0)), (b * mix(1.0, 4294967296.0, _v1)), _fp64_g) * _v2);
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

vec2 df64_twoSqrInRange(float a, float _fp64_g) {
  float _v0 = (a * a);
  vec2 _v1 = df64_split(a, _fp64_g);
  float _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2(_v0, _v2);
}

vec2 df64_twoSqr(float a, float _fp64_g) {
  bool _cse0 = (abs(a) < 1.1641532182693481e-10);
  float _lc0 = mix(1.0, 2.3283064365386963e-10, _cse0);
  float _v2 = (_lc0 * _lc0);
  return (df64_twoSqrInRange((a * mix(1.0, 4294967296.0, _cse0)), _fp64_g) * _v2);
}

vec2 df64_sqr(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqr(a.x, _fp64_g);
  vec2 _v1 = df64_quickTwoSum(_v0.x, (_v0.y + ((a.x * a.y) * 2.0)), _fp64_g);
  return mix(vec2((_v0.x * 2.0), 0.0), _v1, bvec2(((floatBitsToUint(_v1.x) & 2147483647u) < 2139095040u)));
}

vec2 df64_sub(vec2 a, vec2 b, float _fp64_g) {
  return df64_add(a, (-b), _fp64_g);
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
  float m2f = 0.0;
  float dm2 = 1.0;
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    float cx = (df64_narrow(_cse1) + dx);
    float cy = (df64_narrow(_cse2) + dy);
    float zx = 0.0;
    float zy = 0.0;
    float ux = 0.0;
    float uy = 0.0;
    for (uint j = 0u; (j < 160u); j = (j + 1u)) {
      float _gv1 = (zx * zx);
      float _gv2 = (zy * zy);
      if (((_gv1 + _gv2) <= 1000000.0)) {
        float nux = ((((zx * ux) - (zy * uy)) * 2.0) + 1.0);
        uy = (((zx * uy) + (zy * ux)) * 2.0);
        ux = nux;
        float nzx = ((_gv1 - _gv2) + cx);
        zy = (((zx * zy) * 2.0) + cy);
        zx = nzx;
      }
    }
    m2f = ((zx * zx) + (zy * zy));
    dm2 = ((ux * ux) + (uy * uy));
  } else {
    vec2 cx_1 = df64_add(_cse1, vec2(dx, 0.0), _fp64_g);
    vec2 cy_1 = df64_add(_cse2, vec2(dy, 0.0), _fp64_g);
    vec2 _cse3 = vec2(0.0, 0.0);
    vec2 zx_1 = _cse3;
    vec2 zy_1 = _cse3;
    float ux_1 = 0.0;
    float uy_1 = 0.0;
    for (uint j_1 = 0u; (j_1 < 160u); j_1 = (j_1 + 1u)) {
      vec2 _gv3 = df64_sqr(zx_1, _fp64_g);
      vec2 _gv4 = df64_sqr(zy_1, _fp64_g);
      if ((df64_narrow(df64_add(_gv3, _gv4, _fp64_g)) <= 1000000.0)) {
        float zx32 = df64_narrow(zx_1);
        float zy32 = df64_narrow(zy_1);
        float nux_1 = ((((zx32 * ux_1) - (zy32 * uy_1)) * 2.0) + 1.0);
        uy_1 = (((zx32 * uy_1) + (zy32 * ux_1)) * 2.0);
        ux_1 = nux_1;
        vec2 nzx_1 = df64_add(df64_sub(_gv3, _gv4, _fp64_g), cx_1, _fp64_g);
        zy_1 = df64_add((df64_mul(zx_1, zy_1, _fp64_g) * 2.0), cy_1, _fp64_g);
        zx_1 = nzx_1;
      }
    }
    m2f = df64_narrow(df64_add(df64_sqr(zx_1, _fp64_g), df64_sqr(zy_1, _fp64_g), _fp64_g));
    dm2 = ((ux_1 * ux_1) + (uy_1 * uy_1));
  }
  float mz = sqrt(max(m2f, 1.0));
  float de = (((mz * log(mz)) * 0.5) / sqrt(max(dm2, 1e-30)));
  float t = min((de / (span * 0.012)), 40.0);
  float escaped = mix(0.0, 1.0, (m2f > 1000000.0));
  float _gv0 = (-t);
  float glow = (exp((_gv0 * 1.2)) * escaped);
  float body = (exp((_gv0 * 0.25)) * escaped);
  vec3 rgb = ((vec3(0.02, 0.03, 0.08) + (vec3(0.12, 0.2, 0.42) * body)) + (vec3(1.0, 0.85, 0.45) * glow));
  _ret = vec4(rgb, 1.0);
}
