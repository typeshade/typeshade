#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float rounds(vec2 c) {
  vec2 z = vec2(0.0, 0.0);
  float count = 0.0;
  for (int i = 0; (i < 32); i = (i + 1)) {
    if ((length(z) > 2.0)) {
      break;
    }
    z = (vec2(((z.x * z.x) - (z.y * z.y)), ((2.0 * z.x) * z.y)) + c);
    count += 1.0;
  }
  return (count * 0.03125);
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (((2.0 * p.xy) - size._value_) / size._value_.y);
  float t = rounds(((1.3 * uv) - vec2(0.6, 0.0)));
  _ret = vec4(t, (sqrt(t) * 0.8), (1.0 - t), 1.0);
}
