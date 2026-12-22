#version 300 es
precision highp float;
precision highp int;

struct Ring {
  int n;
  float radius;
};
Ring fs_i0_self_;
float[3] fs_bands;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float around4_fs_petal(float r, vec2 p) {
  float _licm0 = p.x;
  float _licm1 = p.y;
  vec2 _licm2 = vec2(0.5, 0.0);
  float best = 1000.0;
  for (int i = 0; (i < 4); i = (i + 1)) {
    float a = (float(i) * 1.5707964);
    float _lc0 = cos(a);
    float _lc1 = sin(a);
    vec2 q = vec2(((_licm0 * _lc0) + (_licm1 * _lc1)), ((_licm1 * _lc0) - (_licm0 * _lc1)));
    best = min(best, (length((q - _licm2)) - r));
  }
  return best;
}

void fs_body(inout float glow, vec2 p, int i) {
  glow += (0.15 / (1.0 + (40.0 * abs(((length(p) - 0.3) - (0.05 * float(i)))))));
}

void times3_fs_body(inout float glow, vec2 p) {
  fs_body(glow, p, 0);
  fs_body(glow, p, 1);
  fs_body(glow, p, 2);
}

void fs_dot(inout float dots, vec2 p, vec2 c) {
  dots = max(dots, (1.0 - smoothstep(0.03, 0.04, length((p - c)))));
}

void Ring_each_fs_dot_fs_i0_self_(inout float dots, vec2 p) {
  for (int i = 0; (i < fs_i0_self_.n); i = (i + 1)) {
    float a = ((float(i) * 6.2831855) / float(fs_i0_self_.n));
    fs_dot(dots, p, (vec2(cos(a), sin(a)) * fs_i0_self_.radius));
  }
}

bool array_some_fs_p_fs_bands(vec2 p) {
  float _cse0 = length(p);
  if ((abs((_cse0 - fs_bands[0])) < 0.012)) {
    return true;
  }
  if ((abs((_cse0 - fs_bands[1])) < 0.012)) {
    return true;
  }
  if ((abs((_cse0 - fs_bands[2])) < 0.012)) {
    return true;
  }
  return false;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 frag = gl_FragCoord;
  vec2 p = vec2((((2.0 * frag.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * frag.y) / size._value_.y)));
  vec3 col = vec3(0.05, 0.06, 0.1);
  col = mix(col, vec3(0.95, 0.7, 0.3), (1.0 - smoothstep(0.0, 0.01, (length(p) - 0.2))));
  col = mix(col, vec3(0.3, 0.7, 0.95), (1.0 - smoothstep(0.0, 0.01, around4_fs_petal(0.1, p))));
  float glow = 0.0;
  times3_fs_body(glow, p);
  col += vec3((glow * 0.3), (glow * 0.2), (glow * 0.6));
  fs_i0_self_ = Ring(6, 0.7);
  float dots = 0.0;
  Ring_each_fs_dot_fs_i0_self_(dots, p);
  col = mix(col, vec3(0.9, 0.3, 0.5), dots);
  fs_bands = float[3](0.8, 0.88, 0.96);
  bool _ifc0 = array_some_fs_p_fs_bands(p);
  col = mix(col, vec3(1.0), bvec3(_ifc0));
  _ret = vec4(col, 1.0);
}
