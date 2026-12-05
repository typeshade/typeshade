#version 300 es
precision highp float;
precision highp int;

struct Ring {
  float width;
  vec2 center;
  float radius;
};
const float Ring_MIN_WIDTH = 0.01;
float Ring_drawn = 0.0;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
void Ring_set_width(inout Ring self_, float w) {
  self_.width = max(w, Ring_MIN_WIDTH);
}

void Ring_set_relativeWidth(inout Ring self_, float f) {
  Ring_set_width(self_, (self_.radius * f));
}

float Ring_coverage(Ring self_, vec2 p) {
  return (1.0 - smoothstep(0.0, 0.012, (abs((length((p - self_.center)) - self_.radius)) - (self_.width * 0.5))));
}

void Ring_count() {
  Ring_drawn += 1.0;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = vec2((((2.0 * p.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * p.y) / size._value_.y)));
  Ring a = Ring(0.05, vec2(0.0), 0.5);
  Ring_set_relativeWidth(a, 0.16);
  Ring b = Ring(0.05, vec2(0.35, 0.2), 0.3);
  Ring_set_width(b, (b.width - 0.1));
  Ring_count();
  Ring_count();
  float ink = max(Ring_coverage(a, uv), Ring_coverage(b, uv));
  vec3 tint = mix(vec3(0.07, 0.08, 0.14), vec3(0.95, 0.74, 0.32), ink);
  _ret = vec4((tint * (Ring_drawn * 0.5)), 1.0);
}
