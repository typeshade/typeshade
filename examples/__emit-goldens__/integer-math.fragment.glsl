#version 300 es
precision highp float;
precision highp int;

struct Grid {
  ivec2 origin;
  uvec2 span;
};
layout(std140) uniform grid_block_ {
  Grid grid;
};

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
uint _idot(uvec2 a, uvec2 b) {
  return a.x * b.x + a.y * b.y;
}

int _idot(ivec2 a, ivec2 b) {
  return a.x * b.x + a.y * b.y;
}
int _irem(int a, int b) {
  int d = (b == 0 || (a == int(0x80000000u) && b == -1)) ? 1 : b;
  return a - (a / d) * d;
}

int _f2i(float x) {
  return int(mix(clamp(x, -2147483648.0, 2147483520.0), 0.0, isnan(x)));
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  float _cse0 = (p.x / size._value_.x);
  float _cse1 = (1.0 - (p.y / size._value_.y));
  vec2 uv = vec2(_cse0, _cse1);
  ivec2 at = ivec2(_f2i((_cse0 * 64.0)), _f2i((_cse1 * 64.0)));
  uvec2 cell = uvec2(uint(at.x), uint(at.y));
  uvec2 magnitude = cell;
  uint width = grid.span.x;
  ivec2 offset = abs((at - grid.origin));
  int squared = _idot(offset, offset);
  uint spread = _idot(magnitude, magnitude);
  vec2 _cse2 = vec2(0.5, 0.5);
  vec2 _lc0 = (uv - _cse2);
  float radial = dot(_lc0, _lc0);
  float rings = (float(_irem(squared, 97)) / 97.0);
  float bands = (float((spread % 53u)) / 53.0);
  float edge = (float((width % 7u)) / 7.0);
  _ret = vec4(rings, bands, ((edge * 0.5) + (radial * 0.5)), (1.0 - ((float(squared) * 0.000244140625) * 0.0)));
}
