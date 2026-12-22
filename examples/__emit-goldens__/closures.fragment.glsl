#version 300 es
precision highp float;
precision highp int;

struct Brush {
  vec3 paint;
  vec3 tint;
};
Brush fs_brush;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float _smoothstep_f32(float lo, float hi, float x) {
  return ((lo == hi) ? float((x > lo)) : smoothstep(lo, hi, x));
}

void Brush_strokes_dab_fs_brush(vec2 p, vec2 c, float r) {
  fs_brush.paint += (fs_brush.tint * (1.0 - _smoothstep_f32((r * 0.8), r, length((p - c)))));
}

vec3 Brush_strokes_fs_brush(vec2 p) {
  Brush_strokes_dab_fs_brush(p, vec2(-0.5, 0.35), 0.18);
  Brush_strokes_dab_fs_brush(p, vec2(0.5, -0.35), 0.14);
  return fs_brush.paint;
}

void fs_ring(inout float glow, float width, vec2 p, float r) {
  glow += (1.0 - _smoothstep_f32((width * 0.5), width, abs((length(p) - r))));
}

void fs_rings(inout float glow, float width, vec2 p, float first, float gap) {
  fs_ring(glow, width, p, first);
  fs_ring(glow, width, p, (first + gap));
  fs_ring(glow, width, p, (first + (gap * 2.0)));
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 frag = gl_FragCoord;
  vec2 p = vec2((((2.0 * frag.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * frag.y) / size._value_.y)));
  float glow = 0.0;
  fs_rings(glow, 0.03, p, 0.3, 0.25);
  vec3 col = mix(vec3(0.05, 0.06, 0.1), vec3(0.95, 0.75, 0.35), clamp(glow, 0.0, 1.0));
  fs_brush = Brush(vec3(0.0), vec3(0.3, 0.6, 0.95));
  col += Brush_strokes_fs_brush(p);
  vec2 spots_0 = vec2(-0.6, 0.6);
  vec2 spots_1 = vec2(0.6, 0.6);
  vec2 spots_2 = vec2(0.0, -0.75);
  col = mix(col, vec3(1.0), bvec3((length((p - spots_0)) < 0.08)));
  col = mix(col, vec3(1.0), bvec3((length((p - spots_1)) < 0.08)));
  col = mix(col, vec3(1.0), bvec3((length((p - spots_2)) < 0.08)));
  _ret = vec4(col, 1.0);
}
