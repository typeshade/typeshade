#version 300 es
precision highp float;
precision highp int;

struct Ray {
  vec2 origin;
  vec2 dir;
};
Ray fs_r;
float[3] fs_w;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
void advance_fs_r(float t) {
  fs_r.origin = (fs_r.origin + (fs_r.dir * t));
}

void liftAll_liftAt_fs_w(float k, int i) {
  fs_w[i] = mix(fs_w[i], 1.0, k);
}

void liftAll_fs_w(float k) {
  liftAll_liftAt_fs_w(k, 0);
  liftAll_liftAt_fs_w(k, 1);
  liftAll_liftAt_fs_w(k, 2);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = vec2((p.x / size._value_.x), (1.0 - (p.y / size._value_.y)));
  float a = (p.x / size._value_.x);
  float b = (1.0 - (p.y / size._value_.y));
  bool _ifc0 = (a > b);
  float _ifc1 = mix(a, b, _ifc0);
  b = mix(b, a, _ifc0);
  a = _ifc1;
  fs_r = Ray(uv, vec2(0.5, -0.25));
  advance_fs_r((b - a));
  fs_w = float[3](a, b, 0.5);
  liftAll_fs_w(0.25);
  mat2 basis = mat2(vec2(1.0, 0.0), vec2(0.0, 1.0));
  basis[1] = (basis[1] * 0.5);
  vec2 q = (basis * (uv - vec2(0.5, 0.5)));
  _ret = vec4(fract((fs_r.origin.x * 3.0)), (fs_w[0] * fs_w[1]), (fs_w[2] * (1.0 - length(q))), 1.0);
}
