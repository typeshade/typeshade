#version 300 es
precision highp float;
precision highp int;

struct Rng {
  uint state;
};
Rng Rng_new_self_;
Rng fs_rng;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
uint _f2u(float x) {
  return uint(mix(clamp(x, 0.0, 4294967040.0), 0.0, isnan(x)));
}
float Rng_next_fs_rng() {
  fs_rng.state = ((fs_rng.state * 747796405u) + 2891336453u);
  uint word = (((fs_rng.state >> (((fs_rng.state >> 28u) + 4u) & 31u)) ^ fs_rng.state) * 277803737u);
  return (float((((word >> 22u) ^ word) >> 8u)) * 5.960464477539063e-8);
}

float Rng_next_Rng_new_self_() {
  Rng_new_self_.state = ((Rng_new_self_.state * 747796405u) + 2891336453u);
  uint word = (((Rng_new_self_.state >> (((Rng_new_self_.state >> 28u) + 4u) & 31u)) ^ Rng_new_self_.state) * 277803737u);
  return (float((((word >> 22u) ^ word) >> 8u)) * 5.960464477539063e-8);
}

Rng Rng_new(uint seed) {
  Rng_new_self_ = Rng(seed);
  Rng_next_Rng_new_self_();
  return Rng_new_self_;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  uvec2 cell = uvec2(_f2u((((((2.0 * p.x) / size._value_.x) - 1.0) + 1.0) * 96.0)), _f2u((((1.0 - ((2.0 * p.y) / size._value_.y)) + 1.0) * 96.0)));
  fs_rng = Rng_new((((cell.x * 1973u) + (cell.y * 9277u)) + 26699u));
  float _seq0 = Rng_next_fs_rng();
  float _seq1 = Rng_next_fs_rng();
  float _seq2 = Rng_next_fs_rng();
  vec3 grain = vec3(_seq0, _seq1, _seq2);
  float _seq3 = Rng_next_fs_rng();
  float _seq4;
  if ((_seq3 > 0.985)) {
    _seq4 = Rng_next_fs_rng();
  } else {
    _seq4 = 0.0;
  }
  float sparkle = _seq4;
  vec3 base = mix(vec3(0.08, 0.1, 0.16), vec3(0.3, 0.22, 0.35), (((1.0 - ((2.0 * p.y) / size._value_.y)) * 0.5) + 0.5));
  _ret = vec4(((base + ((grain - vec3(0.5)) * 0.12)) + vec3(sparkle)), 1.0);
}
