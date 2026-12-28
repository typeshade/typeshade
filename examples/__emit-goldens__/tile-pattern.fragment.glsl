#version 300 es
precision highp float;
precision highp int;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
int _irem(int a, int b) {
  int d = (b == 0 || (a == int(0x80000000u) && b == -1)) ? 1 : b;
  return a - (a / d) * d;
}

int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}
float rings(vec2 cell) {
  float level = 0.0;
  float _cse0 = length(cell);
  level = mix(level, (level + 1.0), (_cse0 < 0.15000000596046448));
  level = mix(level, (level + 1.0), (_cse0 < 0.25));
  level = mix(level, (level + 1.0), (_cse0 < 0.3500000238418579));
  return (level / 3.0);
}
layout(location = 0) out vec4 _ret;

vec4 fs_impl(vec4 p) {
  vec2 grid = ((6.0 * p.xy) / size._value_.y);
  vec2 tile = floor(grid);
  float level = rings((fract(grid) - 0.5));
  if ((_irem((_f2i(tile.x) + _f2i(tile.y)), 2) == 0)) {
    return vec4((0.2 + (0.7 * level)), (0.3 + (0.4 * level)), (0.9 - (0.5 * level)), 1.0);
  }
  return vec4((0.9 - (0.6 * level)), (0.4 + (0.2 * level)), (0.2 + (0.3 * level)), 1.0);
}

void main() {
  _ret = fs_impl(gl_FragCoord);
}
