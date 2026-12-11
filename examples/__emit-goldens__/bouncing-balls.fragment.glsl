#version 300 es
precision highp float;
precision highp int;

struct Frame {
  vec2 size;
  float time;
};

struct Ball {
  vec2 pos;
  float rise;
  float radius;
};
layout(std140) uniform frame_block_ {
  Frame frame;
};
void Ball_bounce(inout Ball self_, float time) {
  self_.pos.y = ((self_.radius - 0.8) + (self_.rise * abs(sin(((3.0 * time) + (4.0 * self_.pos.x))))));
}

float Ball_cover(Ball self_, vec2 p) {
  return (1.0 - smoothstep(0.0, 0.01, (length((p - self_.pos)) - self_.radius)));
}

void drop(inout Ball ball, float time) {
  Ball_bounce(ball, time);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (((2.0 * p.xy) - frame.size) / frame.size.y);
  vec2 flipped = vec2(uv.x, (-uv.y));
  Ball red = Ball(vec2(-0.5, 0.0), 1.2, 0.2);
  Ball blue = Ball(vec2(0.4, 0.0), 0.8, 0.15);
  drop(red, frame.time);
  drop(blue, frame.time);
  float a = Ball_cover(red, flipped);
  float b = Ball_cover(blue, flipped);
  _ret = vec4((0.1 + (0.8 * a)), ((0.1 + (0.3 * a)) + (0.3 * b)), (0.15 + (0.8 * b)), 1.0);
}
