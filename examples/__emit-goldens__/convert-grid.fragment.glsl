#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}

uvec2 _f2u(vec2 x) {
  return uvec2(_f2u(x.x), _f2u(x.y));
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (vec2((p.x / size._value_.x), (1.0 - (p.y / size._value_.y))) * 0.5);
  vec2 scaled = (uv * 4.0);
  uvec2 cell = _f2u(scaled);
  vec2 back = vec2(cell);
  float shade = ((back.x + back.y) / 6.0);
  _ret = vec4(shade, (1.0 - shade), 0.35, 1.0);
}
