#version 300 es
precision highp float;
precision highp int;

const vec3[4] PALETTE = vec3[4](vec3(0.1, 0.1, 0.35), vec3(0.8, 0.2, 0.4), vec3(0.98, 0.65, 0.2), vec3(1.0, 0.95, 0.7));
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (p.xy / size._value_);
  float wavy = (uv.x + (0.1 * sin((10.0 * uv.y))));
  float _i0_scaled = (clamp(wavy, 0.0, 0.999) * 3.0);
  int _i0_i = _f2i(_i0_scaled);
  vec3 _i0ret = mix(PALETTE[_i0_i], PALETTE[(_i0_i + 1)], fract(_i0_scaled));
  _ret = vec4(_i0ret, 1.0);
}
