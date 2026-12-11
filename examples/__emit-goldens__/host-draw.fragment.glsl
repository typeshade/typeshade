#version 300 es
precision highp float;
precision highp int;

struct Frame {
  float time;
  vec2 size;
};
layout(std140) uniform frame_block_ {
  Frame frame;
};
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (p.xy / frame.size);
  float wave = (0.5 + (0.5 * sin(((6.2831853 * uv.x) + frame.time))));
  _ret = vec4(uv.x, uv.y, wave, 1.0);
}
