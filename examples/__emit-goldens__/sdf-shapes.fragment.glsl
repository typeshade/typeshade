#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (((2.0 * p.xy) - size._value_) / size._value_.y);
  float disc = (1.0 - smoothstep(0.0, 0.01, (length((uv - vec2(-0.5, 0.0))) - 0.3)));
  vec2 _i0a0 = (uv - vec2(0.5, 0.0));
  float panel = (1.0 - smoothstep(0.0, 0.01, max((abs(_i0a0.x) - 0.3), (abs(_i0a0.y) - 0.2))));
  _ret = vec4((0.1 + (0.8 * disc)), ((0.1 + (0.4 * disc)) + (0.3 * panel)), (0.15 + (0.8 * panel)), 1.0);
}
