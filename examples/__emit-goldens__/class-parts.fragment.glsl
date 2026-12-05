#version 300 es
precision highp float;
precision highp int;

struct Mover {
  vec2 pos;
  vec2 vel;
};

struct Ring {
  Mover center;
  float radius;
  float width;
};

struct Dot {
  Mover center;
  float size;
};
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

void Mover_step(inout Mover self_, float dt) {
  self_.pos += (self_.vel * dt);
}

void Ring_advance(inout Ring self_, float dt) {
  Mover_step(self_.center, dt);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = vec2((((2.0 * p.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * p.y) / size._value_.y)));
  Ring ring = Ring(Mover(vec2(0.0), vec2(0.0)), 0.3, 0.04);
  ring.center.vel = vec2(0.5, 0.2);
  Ring_advance(ring, 0.5);
  Dot spot = Dot(Mover(vec2(0.0), vec2(0.0)), 0.1);
  spot.center.pos = vec2(-0.45, -0.3);
  vec3 col = vec3(0.06, 0.07, 0.12);
  float _i3_d = abs((length((uv - ring.center.pos)) - ring.radius));
  float _i3_ret = (1.0 - _smoothstep_f32((ring.width * 0.5), ring.width, _i3_d));
  col = mix(col, vec3(0.95, 0.7, 0.3), _i3_ret);
  col = mix(col, vec3(0.3, 0.7, 0.95), (1.0 - _smoothstep_f32((spot.size * 0.8), spot.size, length((uv - spot.center.pos)))));
  _ret = vec4(col, 1.0);
}
