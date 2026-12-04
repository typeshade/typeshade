#version 300 es
precision highp float;
precision highp int;

uint seed = 7u;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
float next() {
  seed = ((seed * 1664525u) + 1013904223u);
  return (float((seed >> 8u)) * 5.960464477539063e-8);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  uvec2 cell = uvec2(_f2u((((((2.0 * p.x) / size._value_.x) - 1.0) + 1.0) * 32.0)), _f2u((((1.0 - ((2.0 * p.y) / size._value_.y)) + 1.0) * 32.0)));
  seed = (((cell.x * 1973u) + (cell.y * 9277u)) + 26699u);
  float r = next();
  float g = next();
  float b = next();
  _ret = vec4(r, g, b, 1.0);
}
