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
Ball fs_red;
Ball fs_blue;
layout(std140) uniform frame_block_ {
  Frame frame;
};
void Ball_bounce_fs_red(float time) {
  fs_red.pos.y = ((fs_red.radius - 0.8) + (fs_red.rise * abs(sin(((3.0 * time) + (4.0 * fs_red.pos.x))))));
}

void Ball_bounce_fs_blue(float time) {
  fs_blue.pos.y = ((fs_blue.radius - 0.8) + (fs_blue.rise * abs(sin(((3.0 * time) + (4.0 * fs_blue.pos.x))))));
}

float Ball_cover_fs_blue(vec2 p) {
  return (1.0 - smoothstep(0.0, 0.01, (length((p - fs_blue.pos)) - fs_blue.radius)));
}

float Ball_cover_fs_red(vec2 p) {
  return (1.0 - smoothstep(0.0, 0.01, (length((p - fs_red.pos)) - fs_red.radius)));
}

void drop_fs_blue(float time) {
  Ball_bounce_fs_blue(time);
}

void drop_fs_red(float time) {
  Ball_bounce_fs_red(time);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (((2.0 * p.xy) - frame.size) / frame.size.y);
  vec2 flipped = vec2(uv.x, (-uv.y));
  fs_red = Ball(vec2(-0.5, 0.0), 1.2, 0.2);
  fs_blue = Ball(vec2(0.4, 0.0), 0.8, 0.15);
  drop_fs_red(frame.time);
  drop_fs_blue(frame.time);
  float a = Ball_cover_fs_red(flipped);
  float b = Ball_cover_fs_blue(flipped);
  _ret = vec4((0.1 + (0.8 * a)), ((0.1 + (0.3 * a)) + (0.3 * b)), (0.15 + (0.8 * b)), 1.0);
}
