#version 300 es
precision highp float;
precision highp int;

struct Body {
  vec2 at;
  vec2 vel;
  float spin;
};
Body fs_b;
void Body_step_fs_b(float dt) {
  fs_b.at = (fs_b.at + (fs_b.vel * dt));
  fs_b.vel = (fs_b.vel * 0.985);
}

void Body_turn_fs_b(float dt) {
  float a = (fs_b.spin * dt);
  float c = cos(a);
  float s = sin(a);
  fs_b.vel = vec2(((fs_b.vel.x * c) - (fs_b.vel.y * s)), ((fs_b.vel.x * s) + (fs_b.vel.y * c)));
}

void Body_advance_fs_b(float dt) {
  Body_turn_fs_b(dt);
  Body_step_fs_b(dt);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 frag = gl_FragCoord;
  vec2 uv = (fract((frag.xy * 0.01)) - vec2(0.5));
  fs_b = Body(uv, (vec2((-uv.y), uv.x) * 0.4), 2.2);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  Body_advance_fs_b(0.05);
  float glow = (1.0 - smoothstep(0.0, 0.6, length(fs_b.at)));
  _ret = vec4(glow, ((glow * 0.4) + (fs_b.spin * 0.1)), (0.6 - (glow * 0.3)), 1.0);
}
