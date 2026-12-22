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

vec2 df64_twoSqr(float a, float _fp64_g) {
  bool _v0 = (abs(a) < 1.1641532182693481e-10);
  float _v1 = (a * mix(1.0, 4294967296.0, _v0));
  float _v2 = (_v1 * _v1);
  vec2 _v3 = df64_split(_v1, _fp64_g);
  float _v4 = (((((_v3.x * _v3.x) - _v2) * _fp64_g) + (((_v3.x * _v3.y) * 2.0) * _fp64_g)) + ((_v3.y * _v3.y) * _fp64_g));
  return (vec2(_v2, _v4) * mix(1.0, 5.421010862427522e-20, _v0));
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

vec2 df64_sqr(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqr(a.x, _fp64_g);
  float _v1 = _v0.x;
  _v0.y = (_v0.y + ((a.x * a.y) * 2.0));
  vec2 _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return mix(vec2((_v1 * 2.0), 0.0), _v2, bvec2((max((floatBitsToUint(_v1) & 2147483647u), (floatBitsToUint(_v2.x) & 2147483647u)) < 2139095040u)));
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  vec2 _licm0 = vec2(-0.800000011920929, 1.1920929132713809e-8);
  vec2 _licm1 = vec2(0.15600000321865082, -3.218650901359865e-9);
  float span = pow(10.0, (-u.zoom_exp));
  float half_ = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float sx = (half_ - mix(1.0, 0.0, _cse0));
  float dx = ((sx - 0.5) * span);
  float dy = (((uv.y - 0.5) * span) * ((u.resolution.y / u.resolution.x) * 2.0));
  float it = 0.0;
  float m2 = 0.0;
  vec2 _cse1 = vec2(u.center.hi.x, u.center.lo.x);
  vec2 _cse2 = vec2(u.center.hi.y, u.center.lo.y);
  if ((_cse0 || (u.fp64 < 0.5))) {
    float zx = (df64_narrow(_cse1) + dx);
    float zy = (df64_narrow(_cse2) + dy);
    float x2 = (zx * zx);
    float y2 = (zy * zy);
    m2 = (x2 + y2);
    for (uint j = 0u; (j < 128u); j = (j + 1u)) {
      if ((m2 > 16.0)) {
        break;
      }
      float nzx = ((x2 - y2) + -0.8);
      zy = (((zx * zy) * 2.0) + 0.156);
      zx = nzx;
      it = (it + 1.0);
      x2 = (zx * zx);
      y2 = (zy * zy);
      m2 = (x2 + y2);
    }
  } else {
    vec2 zx_1 = df64_add(_cse1, vec2(dx, 0.0), _fp64_g);
    vec2 zy_1 = df64_add(_cse2, vec2(dy, 0.0), _fp64_g);
    float hx0 = df64_narrow(zx_1);
    float hy0 = df64_narrow(zy_1);
    m2 = ((hx0 * hx0) + (hy0 * hy0));
    for (uint j_1 = 0u; (j_1 < 128u); j_1 = (j_1 + 1u)) {
      if ((m2 > 16.0)) {
        break;
      }
      vec2 nzx_1 = df64_add(df64_sub(df64_sqr(zx_1, _fp64_g), df64_sqr(zy_1, _fp64_g), _fp64_g), _licm0, _fp64_g);
      zy_1 = df64_add((df64_mul(zx_1, zy_1, _fp64_g) * 2.0), _licm1, _fp64_g);
      zx_1 = nzx_1;
      it = (it + 1.0);
      float hx = df64_narrow(zx_1);
      float hy = df64_narrow(zy_1);
      m2 = ((hx * hx) + (hy * hy));
    }
  }
  float sn = ((it - log2(max(log2(max(m2, 1.0001)), 0.0001))) + 1.0);
  float inside = step(127.5, it);
  float s = (sn * 0.0078125);
  vec3 ph = vec3(0.0, 0.25, 0.6);
  vec3 rgb = (((vec3(0.5) + (cos(((ph + (s * 5.5)) + 2.2)) * 0.5)) * mix(0.35, 1.0, s)) * (1.0 - inside));
  _ret = vec4(rgb, 1.0);
}
