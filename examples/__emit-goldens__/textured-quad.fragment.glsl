#version 300 es
precision highp float;
precision highp int;

#ifndef tint
#define tint 0.85
#endif
const highp float ov_tint_ = tint;
#undef tint
#ifndef desaturate
#define desaturate 0.0
#endif
const highp float ov_desaturate_ = desaturate;
#undef desaturate
uniform sampler2D tex;

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  float _cse0 = (p.x / size._value_.x);
  vec2 uv = vec2(_cse0, (1.0 - (p.y / size._value_.y)));
  vec4 texel = texture(tex, uv);
  uvec2 dims = uvec2(textureSize(tex, 0));
  float width = float(dims.x);
  float edge = clamp(((_cse0 * width) / (width + 1.0)), 0.0, 1.0);
  float grey = dot(texel.rgb, vec3(0.299, 0.587, 0.114));
  vec3 mixed = mix(texel.rgb, vec3(grey, grey, grey), vec3(ov_desaturate_, ov_desaturate_, ov_desaturate_));
  vec3 shaded = (mixed * (ov_tint_ * edge));
  _ret = vec4(shaded, texel.a);
}
