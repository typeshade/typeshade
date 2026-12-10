#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  vec4 tint;
  float gain;
};
layout(std140) uniform u_block_ {
  Uniforms u;
};
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  vec3 rgb = (u.tint.rgb * uv.y);
  _ret = vec4(rgb, u.tint.a);
}
