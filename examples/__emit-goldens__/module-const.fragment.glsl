#version 300 es
precision highp float;
precision highp int;

const uint TILES = 8u;
const int PHASE = -3;
const float GAMMA = 2.2;
const bool INVERT = true;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  float _cse0 = (p.x / size._value_.x);
  float _cse1 = (1.0 - (p.y / size._value_.y));
  float _cse2 = float(TILES);
  uint cx = _f2u((_cse0 * _cse2));
  uint cy = _f2u((_cse1 * _cse2));
  uint parity = (((cx + cy) + uint((PHASE + 8))) & 1u);
  float ramp = pow(_cse1, GAMMA);
  float dark = (ramp * 0.25);
  float v = mix(mix(dark, ramp, INVERT), mix(ramp, dark, INVERT), (parity == 0u));
  _ret = vec4(v, v, v, 1.0);
}
