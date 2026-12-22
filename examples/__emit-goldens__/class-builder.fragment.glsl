#version 300 es
precision highp float;
precision highp int;

struct Disc {
  float radius;
  vec2 center;
  vec3 tint;
};

struct Capped {
  float radius;
  vec2 center;
  vec3 tint;
};
const float Disc_SIZE = 0.2;
const float Capped_SIZE = 0.35;
Disc Disc_unit_d;
Capped Capped_unit_d;
Disc fs_a;
Capped fs_b;
Disc fs_chain;
Disc fs_c;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

Disc Disc_at_fs_chain(vec2 c) {
  fs_chain.center = c;
  return fs_chain;
}

Disc Disc_at_fs_a(vec2 c) {
  fs_a.center = c;
  return fs_a;
}

void Disc_set_size_fs_chain(float r) {
  fs_chain.radius = max(r, 0.01);
}

Disc Disc_sized_fs_chain(float r) {
  Disc_set_size_fs_chain(r);
  return fs_chain;
}

Disc Disc_tinted_fs_chain(vec3 c) {
  fs_chain.tint = c;
  return fs_chain;
}

Disc Disc_tinted_fs_a(vec3 c) {
  fs_a.tint = c;
  return fs_a;
}

void Disc_set_size_Disc_unit_d(float r) {
  Disc_unit_d.radius = max(r, 0.01);
}

float Disc_coverage_fs_c(vec2 p) {
  return (1.0 - _smoothstep_f32((fs_c.radius - 0.01), fs_c.radius, length((p - fs_c.center))));
}

float Disc_coverage_fs_a(vec2 p) {
  return (1.0 - _smoothstep_f32((fs_a.radius - 0.01), fs_a.radius, length((p - fs_a.center))));
}

Disc Disc_unit() {
  Disc_unit_d = Disc(0.2, vec2(0.0), vec3(1.0));
  Disc_set_size_Disc_unit_d(Disc_SIZE);
  return Disc_unit_d;
}

void Capped_super_Disc_set_size_fs_b(float r) {
  fs_b.radius = max(r, 0.01);
}

void Capped_set_size_fs_b(float r) {
  Capped_super_Disc_set_size_fs_b(min(r, 0.3));
}

void Capped_super_Disc_set_size_Capped_unit_d(float r) {
  Capped_unit_d.radius = max(r, 0.01);
}

void Capped_set_size_Capped_unit_d(float r) {
  Capped_super_Disc_set_size_Capped_unit_d(min(r, 0.3));
}

Capped Capped_at_fs_b(vec2 c) {
  fs_b.center = c;
  return fs_b;
}

Capped Capped_tinted_fs_b(vec3 c) {
  fs_b.tint = c;
  return fs_b;
}

Capped Capped_unit() {
  Capped_unit_d = Capped(0.2, vec2(0.0), vec3(1.0));
  Capped_set_size_Capped_unit_d(Capped_SIZE);
  return Capped_unit_d;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = vec2((((2.0 * p.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * p.y) / size._value_.y)));
  fs_a = Disc_unit();
  Disc_at_fs_a(vec2(-0.45, 0.0));
  Disc_tinted_fs_a(vec3(0.95, 0.74, 0.32));
  fs_b = Capped_unit();
  Capped_at_fs_b(vec2(0.4, 0.0));
  Capped_tinted_fs_b(vec3(0.3, 0.6, 0.95));
  Capped_set_size_fs_b((fs_b.radius * 2.0));
  fs_chain = Disc(0.2, vec2(0.0), vec3(1.0));
  Disc_at_fs_chain(vec2(0.0, 0.55));
  Disc_sized_fs_chain(0.1);
  fs_c = Disc_tinted_fs_chain(vec3(0.9, 0.3, 0.4));
  vec3 col = mix(vec3(0.07, 0.08, 0.14), fs_a.tint, Disc_coverage_fs_a(uv));
  col = mix(col, fs_b.tint, (1.0 - _smoothstep_f32((fs_b.radius - 0.01), fs_b.radius, length((uv - fs_b.center)))));
  col = mix(col, fs_c.tint, Disc_coverage_fs_c(uv));
  _ret = vec4(col, 1.0);
}
