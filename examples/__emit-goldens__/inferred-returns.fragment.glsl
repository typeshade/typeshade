#version 300 es
precision highp float;
precision highp int;

struct Rng {
  uint seed;
};

struct Orbit {
  float radius;
  float speed;
};
Orbit fs_orbit;
Rng fs_rng;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float Rng_next_fs_rng() {
  fs_rng.seed = ((fs_rng.seed * 1664525u) + 1013904223u);
  return (float((fs_rng.seed >> 8u)) * 5.960464477539063e-8);
}

void Orbit_set_span_fs_orbit(float d) {
  fs_orbit.radius = (d * 0.5);
}

vec2 Orbit_at_fs_orbit(float t) {
  float a = (t * fs_orbit.speed);
  return (vec2(cos(a), sin(a)) * fs_orbit.radius);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 frag = gl_FragCoord;
  vec2 p = vec2((((2.0 * frag.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * frag.y) / size._value_.y)));
  fs_orbit = Orbit(0.45, 1.5);
  Orbit_set_span_fs_orbit(0.9);
  fs_rng = Rng(7u);
  float glow = 0.0;
  for (int i = 0; (i < 5); i = (i + 1)) {
    float _seq0 = Rng_next_fs_rng();
    float t = ((((6.2831855 / fs_orbit.speed) * float(i)) / 5.0) + ((_seq0 - 0.5) * 0.3));
    vec2 a = Orbit_at_fs_orbit(t);
    vec2 b = Orbit_at_fs_orbit((t + 0.05));
    bool _i3a0 = (distance(p, a) < distance(p, b));
    vec2 _i3ret = mix(b, a, bvec2(_i3a0));
    float _i2a0 = distance(p, _i3ret);
    glow += (0.004 / ((_i2a0 * _i2a0) + 0.002));
  }
  float _i4a1 = (1.0 - smoothstep(0.0, 0.01, abs((length(p) - (fs_orbit.radius * 0.6)))));
  vec3 col = min(vec3(((0.3 * glow) + _i4a1), ((0.6 * glow) + (0.8 * _i4a1)), (glow + (0.5 * _i4a1))), vec3(1.0));
  _ret = vec4(col, 1.0);
}
