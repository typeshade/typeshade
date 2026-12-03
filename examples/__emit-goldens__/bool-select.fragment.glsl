#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  float _cse0 = (1.0 - (p.y / size._value_.y));
  float _cse2 = (p.x / size._value_.x);
  vec2 uv = vec2(_cse2, _cse0);
  bvec2 past = greaterThan(uv, vec2(0.5, 0.5));
  vec3 cool = vec3(0.1, 0.3, 0.8);
  vec3 warm = vec3(0.9, 0.5, 0.1);
  bool _cse1 = (_cse2 > 0.5);
  bvec3 mask = bvec3(_cse1, _cse1, (_cse0 > 0.5));
  vec3 color = mix(cool, warm, mask);
  if (all(past)) {
    color = (color * 1.2);
  } else if ((any(past) == false)) {
    color = (color * 0.6);
  }
  _ret = vec4(color, 1.0);
}
