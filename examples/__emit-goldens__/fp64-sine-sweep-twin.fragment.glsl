#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  vec2 resolution;
  vec2 base;
  float fp64;
};
layout(std140) uniform u_block_ {
  Uniforms u;
};

uniform highp sampler2D _fp64;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

vec3 df64_quotientScale(float a, float b) {
  float _v0 = abs(a);
  float _v1 = abs(b);
  float _v2 = mix(mix(1.0, 18446744073709552000.0, (max(_v0, _v1) < 1.0)), 2.3283064365386963e-10, (max(_v0, _v1) > 7.922816251426434e+28));
  bool _v3 = (_v0 < _v1);
  return vec3(mix((_v2 * 0.5), _v2, _v3), _v2, mix(2.0, 1.0, _v3));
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

vec2 df64_addInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoSum(a.x, b.x, _fp64_g);
  vec2 _v2 = df64_twoSum(a.y, b.y, _fp64_g);
  _v0.y = (_v0.y + _v2.x);
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + _v2.y);
  vec2 _v3 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return _v3;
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

vec2 df64_mulInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProd(a.x, b.x, _fp64_g);
  _v0.y = (_v0.y + (a.x * b.y));
  _v0 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  _v0.y = (_v0.y + (a.y * b.x));
  vec2 _v2 = df64_quickTwoSum(_v0.x, _v0.y, _fp64_g);
  return _v2;
}

vec2 df64_div(vec2 a, vec2 b, float _fp64_g) {
  vec3 _v0 = df64_quotientScale(a.x, b.x);
  vec2 _v1 = (a * _v0.x);
  vec2 _v2 = (b * _v0.y);
  float _v3 = (_fp64_g / _v2.x);
  vec2 _v4 = (_v1 * _v3);
  float _v5 = df64_addInRange(_v1, (-df64_mulInRange(_v2, _v4, _fp64_g)), _fp64_g).x;
  vec2 _v6 = df64_twoProd(_v3, _v5, _fp64_g);
  vec2 _v7 = df64_addInRange(_v4, _v6, _fp64_g);
  vec2 _v8 = (mix(vec2(_v4.x, 0.0), _v7, bvec2((max((floatBitsToUint(_v5) & 2147483647u), (floatBitsToUint(_v4.x) & 2147483647u)) < 2139095040u))) * _v0.z);
  return mix(vec2(_v8.x, 0.0), _v8, bvec2(((floatBitsToUint(_v8.x) & 2147483647u) < 2139095040u)));
}

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}

vec2 df64_nint(vec2 a, float _fp64_g) {
  float _v0 = floor((a.x + 0.5));
  float _v1 = mix(_v0, (_v0 - 1.0), ((abs((_v0 - a.x)) == 0.5) && (a.y < 0.0)));
  vec2 _sel0;
  if ((_v0 == a.x)) {
    _sel0 = df64_quickTwoSum(_v0, floor((a.y + 0.5)), _fp64_g);
  } else {
    _sel0 = vec2(_v1, 0.0);
  }
  return _sel0;
}

vec2 df64_sin_taylor(vec2 a, float _fp64_g) {
  vec2 _v0 = (-df64_mul(a, a, _fp64_g));
  vec2 _v1 = df64_mul(a, _v0, _fp64_g);
  vec2 _v2 = df64_add(a, df64_mul(_v1, vec2(0.1666666716337204, -4.967053879312289e-9), _fp64_g), _fp64_g);
  vec2 _v3 = df64_mul(_v1, _v0, _fp64_g);
  return df64_add(_v2, df64_mul(_v3, vec2(0.008333333767950535, -4.34617203337595e-10), _fp64_g), _fp64_g);
}

vec2 df64_cos_taylor(vec2 a, float _fp64_g) {
  vec2 _v0 = (-df64_mul(a, a, _fp64_g));
  vec2 _v1 = df64_add(vec2(1.0, 0.0), df64_mul(_v0, vec2(0.5, 0.0), _fp64_g), _fp64_g);
  vec2 _v2 = df64_mul(_v0, _v0, _fp64_g);
  vec2 _v3 = df64_add(_v1, df64_mul(_v2, vec2(0.0416666679084301, -1.2417634698280722e-9), _fp64_g), _fp64_g);
  vec2 _v4 = df64_mul(_v2, _v0, _fp64_g);
  return df64_add(_v3, df64_mul(_v4, vec2(0.0013888889225199819, -3.3631094437103215e-11), _fp64_g), _fp64_g);
}

vec2 df64_sin(vec2 a, float _fp64_g) {
  vec2 _cse0 = vec2(6.2831854820251465, -1.7484555314695172e-7);
  vec2 _v0 = df64_nint(df64_div(a, _cse0, _fp64_g), _fp64_g);
  vec2 _v1 = df64_sub(a, df64_mul(_cse0, _v0, _fp64_g), _fp64_g);
  float _v2 = floor(((_v1.x / 1.5707963705062866) + 0.5));
  vec2 _v3 = df64_sub(_v1, df64_mul(vec2(1.5707963705062866, -4.371138828673793e-8), vec2(_v2, 0.0), _fp64_g), _fp64_g);
  float _v4 = floor(((_v3.x / 0.19634954631328583) + 0.5));
  vec2 _v5 = df64_sub(_v3, df64_mul(vec2(0.19634954631328583, -5.463923535842241e-9), vec2(_v4, 0.0), _fp64_g), _fp64_g);
  vec2 _v6 = df64_sin_taylor(_v5, _fp64_g);
  vec2 _v7 = df64_cos_taylor(_v5, _fp64_g);
  float _v8 = abs(_v4);
  vec2 _sel1 = vec2(0.0);
  vec2 _cse1 = vec2(0.7071067690849304, 1.2101617485882343e-8);
  bool _gv0 = (_v8 == 1.0);
  if (_gv0) {
    _sel1 = vec2(0.9807852506637573, 2.9739473106360492e-8);
  } else {
    _sel1 = mix(mix(mix(vec2(1.0, 0.0), _cse1, bvec2((_v8 == 4.0))), vec2(0.8314695954322815, 1.687026340846387e-8), bvec2((_v8 == 3.0))), vec2(0.9238795042037964, 2.830748968563057e-8), bvec2((_v8 == 2.0)));
  }
  vec2 _v9 = _sel1;
  vec2 _sel2;
  if (_gv0) {
    _sel2 = vec2(0.19509032368659973, -1.6704715388726754e-9);
  } else {
    _sel2 = mix(mix(mix(vec2(0.0, 0.0), _cse1, bvec2((_v8 == 4.0))), vec2(0.5555702447891235, -1.1769521357507529e-8), bvec2((_v8 == 3.0))), vec2(0.3826834261417389, 6.2233507236442165e-9), bvec2((_v8 == 2.0)));
  }
  vec2 _v10 = _sel2;
  vec2 _v11 = mix((-_v10), _v10, bvec2((_v4 >= 0.0)));
  vec2 _v12 = df64_add(df64_mul(_v9, _v6, _fp64_g), df64_mul(_v11, _v7, _fp64_g), _fp64_g);
  vec2 _v13 = df64_sub(df64_mul(_v9, _v7, _fp64_g), df64_mul(_v11, _v6, _fp64_g), _fp64_g);
  return mix(mix(mix((-_v12), (-_v13), bvec2((_v2 == -1.0))), _v13, bvec2((_v2 == 1.0))), _v12, bvec2((_v2 == 0.0)));
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _fp64_g = texelFetch(_fp64, ivec2(0, 0), 0).x;
  float halfUv = (uv.x * 2.0);
  bool _cse0 = (uv.x < 0.5);
  float sx = (halfUv - mix(1.0, 0.0, _cse0));
  bool isF32 = (_cse0 || (u.fp64 < 0.5));
  float _gv0 = (sx * 25.132741228718345);
  vec2 arg64 = df64_add(u.base, vec2(_gv0, 0.0), _fp64_g);
  float _cse1 = uintBitsToFloat(floatBitsToUint(0.0));
  float y64 = df64_narrow(df64_sin(df64_add(arg64, vec2(_cse1, _cse1), _fp64_g), _fp64_g));
  float y32 = sin((df64_narrow(u.base) + _gv0));
  float v = mix(y64, y32, isF32);
  float py = ((uv.y - 0.5) * 2.0);
  float px = (2.0 / u.resolution.y);
  float gxf = fract((sx * 10.0));
  float gyf = fract(((py + 1.0) * 4.0));
  float dgx = min(gxf, (1.0 - gxf));
  float dgy = min(gyf, (1.0 - gyf));
  float aaCx = (30.0 / u.resolution.x);
  float aaCy = (20.0 / u.resolution.y);
  float grid = ((1.0 - _smoothstep_f32(0.0, aaCx, dgx)) + (1.0 - _smoothstep_f32(0.0, aaCy, dgy)));
  vec3 paper = vec3(0.96, 0.94, 0.88);
  vec3 rgb0 = mix(paper, vec3(0.72, 0.78, 0.86), (min(grid, 1.0) * 0.45));
  float fill = step(py, v);
  vec3 rgb1 = mix(rgb0, vec3(0.62, 0.74, 0.9), (fill * 0.4));
  float ink = (1.0 - _smoothstep_f32((px * 1.2), (px * 3.0), abs((v - py))));
  vec3 rgb2 = mix(rgb1, vec3(0.13, 0.16, 0.3), (ink * 0.85));
  float _lc0 = (px * 1.5);
  float axis = min(_smoothstep_f32(0.0, _lc0, abs(py)), _smoothstep_f32(0.0, _lc0, (abs((sx - 0.5)) * 2.0)));
  vec3 rgb = mix(vec3(0.35, 0.33, 0.3), rgb2, axis);
  _ret = vec4(rgb, 1.0);
}
