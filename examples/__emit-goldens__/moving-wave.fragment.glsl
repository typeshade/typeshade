#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform Frame {
  vec2 size;
  float time;
} frame;
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (p.xy / frame.size);
  float wave = (0.5 + (0.5 * sin(((12.0 * uv.x) + (3.0 * frame.time)))));
  _ret = vec4(uv.y, (0.5 * wave), wave, 1.0);
}
