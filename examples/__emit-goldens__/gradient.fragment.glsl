#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  vec4 top;
  vec4 bottom;
  float mix_bias;
};
layout(std140) uniform u_block_ {
  Uniforms u;
};
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  _ret = vec4(mix(u.bottom.rgb, u.top.rgb, (uv.y + u.mix_bias)), 1.0);
}
