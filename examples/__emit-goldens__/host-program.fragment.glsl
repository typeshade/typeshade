#version 300 es
precision highp float;
precision highp int;

struct Sky {
  vec2 size;
  float time;
};
layout(std140) uniform sky_block_ {
  Sky sky;
};
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (p.xy / sky.size);
  _ret = vec4(uv.x, (1.0 - uv.y), (0.5 + (0.5 * cos(sky.time))), 1.0);
}
