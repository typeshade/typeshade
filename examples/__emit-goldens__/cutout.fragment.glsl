#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
vec4 discardOutsideCircle(vec2 p) {
  float r = length(p);
  if ((r > 1.0)) {
    discard;
  }
  float edge = fwidth(r);
  float rim = clamp(((1.0 - r) / (edge + 0.0001)), 0.0, 1.0);
  float fall = (exp2(((-r) * 2.0)) * (1.0 - pow(r, 2.0)));
  vec3 tint = mix(vec3(0.06, 0.1, 0.35), vec3(1.0), vec3(fall));
  vec3 shaded = (tint * rim);
  return vec4(shaded, 1.0);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = vec2((((2.0 * p.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * p.y) / size._value_.y)));
  _ret = discardOutsideCircle(uv);
}
