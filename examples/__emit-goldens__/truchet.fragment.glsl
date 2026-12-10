#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  float time;
  vec2 resolution;
  float tiles;
};
layout(std140) uniform U_block_ {
  Uniforms U;
};
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

float hash(vec2 p) {
  return fract((sin(dot(p, vec2(127.1, 311.7))) * 43758.5453));
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  vec2 _cse0 = (vec2((uv.x * (U.resolution.x / U.resolution.y)), uv.y) * U.tiles);
  vec2 _v0 = floor(_cse0);
  vec2 _v1 = fract(_cse0);
  float _v2 = hash(_v0);
  vec2 _v3 = vec2(mix(_v1.x, (1.0 - _v1.x), step(0.5, _v2)), _v1.y);
  vec2 _cse1 = vec2(1.0, 1.0);
  float _gv0 = abs((length(_v3) - 0.5));
  float _gv1 = abs((length((_v3 - _cse1)) - 0.5));
  float _v4 = min(_gv0, _gv1);
  float _v5 = (fwidth(_v4) * 1.4);
  _ret = vec4(mix(vec3(0.04, 0.05, 0.09), ((vec3(0.5) + (cos(((((hash((_v0 + vec2(7.7, 3.1))) * 0.4) + (U.time * 0.05)) + vec3(0.0, 0.33, 0.67)) * 6.283)) * 0.5)) * ((sin(((mix(atan((_v1.y - 1.0), (_v3.x - 1.0)), atan(_v1.y, _v3.x), step(_gv0, _gv1)) * 6.0) + (U.time * 2.5))) * 0.35) + 0.65)), (1.0 - _smoothstep_f32((0.13 - _v5), (0.13 + _v5), _v4))), 1.0);
}
