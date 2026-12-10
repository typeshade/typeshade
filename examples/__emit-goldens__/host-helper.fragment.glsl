#version 300 es
precision highp float;
precision highp int;

struct View {
  vec2 size;
};
layout(std140) uniform view_block_ {
  View view;
};
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 _i0a0 = (p.xy / view.size);
  float h = (0.5 + ((0.25 * sin((6.2831853 * _i0a0.x))) * cos((6.2831853 * _i0a0.y))));
  _ret = vec4(h, h, h, 1.0);
}
