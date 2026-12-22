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
int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}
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

float df64_narrow(vec2 a) {
  return (a.x + a.y);
}

uint df64_mulHigh(uint a, uint b) {
  uint _v0 = (a >> 16u);
  uint _v1 = (a & 65535u);
  uint _v2 = (b >> 16u);
  uint _v3 = (b & 65535u);
  uint _v4 = (_v1 * _v2);
  uint _v5 = (_v0 * _v3);
  return ((((_v0 * _v2) + (_v4 >> 16u)) + (_v5 >> 16u)) + (((((_v1 * _v3) >> 16u) + (_v4 & 65535u)) + (_v5 & 65535u)) >> 16u));
}

uvec2 df64_quarterTurns(uint bits) {
  uint _v0 = ((bits >> 23u) & 255u);
  uint _v1 = ((bits & 8388607u) | 8388608u);
  uint _v2 = (_v0 - 24u);
  uint _gv0 = (_v2 >> 5u);
  bool _v3 = ((_gv0 & 4u) != 0u);
  uint _v4 = (_v3 ? 2734261102u : 0u);
  uint _v5 = (_v3 ? 1313084713u : 0u);
  uint _v6 = (_v3 ? 4230436817u : 0u);
  uint _v7 = (_v3 ? 4113882560u : 0u);
  uint _v8 = (_v3 ? 3680671129u : 2734261102u);
  uint _v9 = (_v3 ? 1011060801u : 1313084713u);
  uint _v10 = (_v3 ? 4266746795u : 4230436817u);
  bool _v11 = ((_gv0 & 2u) != 0u);
  uint _v12 = (_v11 ? _v6 : _v4);
  uint _v13 = (_v11 ? _v7 : _v5);
  uint _v14 = (_v11 ? _v8 : _v6);
  uint _v15 = (_v11 ? _v9 : _v7);
  uint _v16 = (_v11 ? _v10 : _v8);
  bool _v17 = ((_gv0 & 1u) != 0u);
  uint _v18 = (_v17 ? _v13 : _v12);
  uint _v19 = (_v17 ? _v14 : _v13);
  uint _v20 = (_v17 ? _v15 : _v14);
  uint _v21 = (_v17 ? _v16 : _v15);
  uint _v22 = (_v2 & 31u);
  uint _gv1 = (31u - _v22);
  uint _v23 = ((_v18 << (_v22 & 31u)) | ((_v19 >> 1u) >> (_gv1 & 31u)));
  uint _v24 = ((_v19 << (_v22 & 31u)) | ((_v20 >> 1u) >> (_gv1 & 31u)));
  uint _v25 = ((_v20 << (_v22 & 31u)) | ((_v21 >> 1u) >> (_gv1 & 31u)));
  uint _v26 = (_v1 * _v24);
  bool _gv2 = (_v0 >= 24u);
  uint _v27 = 0u;
  if (_gv2) {
    _v27 = (_v26 + df64_mulHigh(_v1, _v25));
  }
  uvec2 _sel0;
  if (_gv2) {
    _sel0 = uvec2((((_v1 * _v23) + df64_mulHigh(_v1, _v24)) + ((_v27 < _v26) ? 1u : 0u)), _v27);
  } else {
    _sel0 = uvec2(0u, 0u);
  }
  return _sel0;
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

vec2 df64_mulInRange(vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProdInRange(a.x, b.x, _fp64_g);
  vec2 _v1 = df64_quickTwoSum(_v0.x, (_v0.y + (a.x * b.y)), _fp64_g);
  return df64_quickTwoSum(_v1.x, (_v1.y + (a.y * b.x)), _fp64_g);
}

vec3 df64_reduceLarge(vec2 a, float _fp64_g) {
  uint _cse0 = floatBitsToUint(a.x);
  uint _v1 = floatBitsToUint(a.y);
  uvec2 _v2 = df64_quarterTurns(_cse0);
  uvec2 _v3 = df64_quarterTurns(_v1);
  bool _v4 = (((_cse0 ^ _v1) >> 31u) == 1u);
  uint _v5 = (_v4 ? (_v2.y - _v3.y) : (_v2.y + _v3.y));
  uint _v6 = ((_v4 ? (_v2.y < _v3.y) : (_v5 < _v2.y)) ? 1u : 0u);
  uint _v7 = (_v4 ? ((_v2.x - _v3.x) - _v6) : ((_v2.x + _v3.x) + _v6));
  uint _v8 = ((_v7 + 536870912u) >> 30u);
  int _v9 = int((_v7 - (_v8 << 30u)));
  vec2 _v10 = df64_quickTwoSum((float((_v9 >> 14)) * 0.0000152587890625), (float(((uint((_v9 & 16383)) << 10u) | (_v5 >> 22u))) * 9.094947017729282e-13), _fp64_g);
  vec2 _v11 = df64_mulInRange(df64_quickTwoSum(_v10.x, (_v10.y + (float((_v5 & 4194303u)) * 2.168404344971009e-19)), _fp64_g), vec2(1.5707963705062866, -4.371138828673793e-8), _fp64_g);
  return mix(vec3(sin(a.x), 0.0, 0.0), (vec3(_v11.x, _v11.y, float(_v8)) * mix(1.0, -1.0, (a.x < 0.0))), bvec3(((_cse0 & 2147483647u) < 2139095040u)));
}

vec3 df64_reduce(vec2 a, float _fp64_g) {
  if ((abs(a.x) >= 1024.0)) {
    return df64_reduceLarge(a, _fp64_g);
  }
  float _v0 = floor(((a.x * 0.6366197466850281) + 0.5));
  vec2 _v1 = df64_twoSum((a.x - (_v0 * 1.57080078125)), (_v0 * 0.000004454515874385834), _fp64_g);
  vec2 _v2 = df64_twoSum(a.y, (_v0 * -6.077272018956137e-11), _fp64_g);
  vec2 _v3 = df64_addInRange(_v1, df64_quickTwoSum(_v2.x, (_v2.y + (_v0 * 1.7151245100058819e-15)), _fp64_g), _fp64_g);
  return vec3(_v3.x, _v3.y, _v0);
}

vec2 df64_twoSqrInRange(float a, float _fp64_g) {
  float _v0 = (a * a);
  vec2 _v1 = df64_split(a, _fp64_g);
  float _v2 = (((((_v1.x * _v1.x) - _v0) * _fp64_g) + (((_v1.x * _v1.y) * 2.0) * _fp64_g)) + ((_v1.y * _v1.y) * _fp64_g));
  return vec2(_v0, _v2);
}

vec2 df64_sqrInRange(vec2 a, float _fp64_g) {
  vec2 _v0 = df64_twoSqrInRange(a.x, _fp64_g);
  return df64_quickTwoSum(_v0.x, (_v0.y + ((a.x * a.y) * 2.0)), _fp64_g);
}

vec2 df64_plusSmallProduct(vec2 c, vec2 a, vec2 b, float _fp64_g) {
  vec2 _v0 = df64_twoProdInRange(a.x, b.x, _fp64_g);
  float _v1 = (_v0.y + ((a.x * b.y) + (a.y * b.x)));
  vec2 _v2 = df64_quickTwoSum(c.x, _v0.x, _fp64_g);
  return df64_quickTwoSum(_v2.x, (_v2.y + (c.y + _v1)), _fp64_g);
}

vec2 df64_sinReduced(vec3 angle, int quarters, float _fp64_g) {
  int _v0 = (_f2i(angle.z) + quarters);
  bool _v1 = ((_v0 & 1) == 0);
  vec2 _v2 = vec2(angle.x, angle.y);
  vec2 _v3 = df64_sqrInRange(_v2, _fp64_g);
  vec2 _v4 = mix(vec2(-0.5, 0.0), vec2(-0.1666666716337204, 4.967053879312289e-9), bvec2(_v1));
  vec2 _v5 = mix(vec2(0.0416666679084301, -1.2417634698280722e-9), vec2(0.008333333767950535, -4.34617203337595e-10), bvec2(_v1));
  vec2 _v6 = mix(vec2(-0.0013888889225199819, 3.3631094437103215e-11), vec2(-0.00019841270113829523, 2.725596874933456e-12), bvec2(_v1));
  vec2 _v7 = mix(vec2(0.000024801587642286904, -3.40699609366682e-13), vec2(0.0000027557318844628753, 3.793571224297229e-14), bvec2(_v1));
  float _v8 = mix(-2.755731998149713e-7, -2.5052107943679403e-8, _v1);
  float _v9 = mix(2.0876755879584152e-9, 1.6059044372074283e-10, _v1);
  float _v10 = mix(-1.147074536050896e-11, -7.647163609812713e-13, _v1);
  float _v11 = mix(4.7794772561329454e-14, 2.8114573589663704e-15, _v1);
  vec2 _v13 = df64_quickTwoSum(_v7.x, (_v7.y + (_v3.x * (_v8 + (_v3.x * (_v9 + (_v3.x * (_v10 + (_v3.x * _v11)))))))), _fp64_g);
  vec2 _v14 = df64_plusSmallProduct(_v6, _v3, _v13, _fp64_g);
  vec2 _v15 = df64_plusSmallProduct(_v5, _v3, _v14, _fp64_g);
  vec2 _v16 = df64_plusSmallProduct(_v4, _v3, _v15, _fp64_g);
  vec2 _v17 = mix(vec2(1.0, 0.0), _v2, bvec2(_v1));
  vec2 _v18 = df64_plusSmallProduct(_v17, df64_mulInRange(_v3, _v17, _fp64_g), _v16, _fp64_g);
  return mix((-_v18), _v18, bvec2(((_v0 & 2) == 0)));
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
  float y64 = df64_narrow(df64_sinReduced(df64_reduce(arg64, _fp64_g), 0, _fp64_g));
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
