#version 300 es
precision highp float;
precision highp int;

highp uint _pack4x8unorm(highp vec4 _fv) {
  return (uint(floor(0.5 + clamp(_fv.x, 0.0, 1.0) * 255.0)) | (uint(floor(0.5 + clamp(_fv.y, 0.0, 1.0) * 255.0)) << 8) | (uint(floor(0.5 + clamp(_fv.z, 0.0, 1.0) * 255.0)) << 16) | (uint(floor(0.5 + clamp(_fv.w, 0.0, 1.0) * 255.0)) << 24));
}

highp uint _pack4x8snorm(highp vec4 _fv) {
  return (uint(int(floor(0.5 + clamp(_fv.x, -1.0, 1.0) * 127.0)) & 0xFF) | (uint(int(floor(0.5 + clamp(_fv.y, -1.0, 1.0) * 127.0)) & 0xFF) << 8) | (uint(int(floor(0.5 + clamp(_fv.z, -1.0, 1.0) * 127.0)) & 0xFF) << 16) | (uint(int(floor(0.5 + clamp(_fv.w, -1.0, 1.0) * 127.0)) & 0xFF) << 24));
}

highp vec4 _unpack4x8unorm(highp uint _fv) {
  return (vec4(uvec4(_fv, _fv >> 8, _fv >> 16, _fv >> 24) & 0xFFu) / 255.0);
}

highp vec4 _unpack4x8snorm(highp uint _fv) {
  return max(vec4(ivec4(uvec4(_fv, _fv >> 8, _fv >> 16, _fv >> 24) << 24) >> 24) / 127.0, vec4(-1.0));
}

highp vec3 _quantizeF16(highp vec3 _fv) {
  return vec3(unpackHalf2x16(packHalf2x16(vec2(_fv.x, 0.0))).x, unpackHalf2x16(packHalf2x16(vec2(_fv.y, 0.0))).x, unpackHalf2x16(packHalf2x16(vec2(_fv.z, 0.0))).x);
}
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  vec2 origin = vec2(0.0, 0.0);
  uint bands_1 = 2u;
  uint rgba8Bits = _pack4x8unorm(vec4(uv, 0.25, 1.0));
  vec4 rgba8 = _unpack4x8unorm(rgba8Bits);
  vec2 _cse0 = vec2(1.0, 1.0);
  uint signed8Bits = _pack4x8snorm(vec4(((uv * 2.0) - _cse0), -0.5, 1.0));
  vec4 signed8 = _unpack4x8snorm(signed8Bits);
  vec2 half_ = unpackHalf2x16(packHalf2x16(uv));
  vec2 u16 = unpackUnorm2x16(packUnorm2x16(uv));
  vec2 s16 = unpackSnorm2x16(packSnorm2x16((uv - origin)));
  uint bits = floatBitsToUint((uv.x + 1.0));
  float exponent = (float(((bits >> 23u) & 255u)) / 255.0);
  float back = uintBitsToFloat(bits);
  uvec2 pair = floatBitsToUint((uv + _cse0));
  vec2 backPair = uintBitsToFloat(pair);
  vec3 grade = vec3(half_.x, u16.y, exponent);
  vec3 coarse = _quantizeF16(grade);
  bool lit = ((back > 1.5) && (backPair.x > 1.5));
  float edge = (mix(0.0, 0.15, lit) + mix(0.0, 0.1, (uv.x > 0.98)));
  float banded = (float(bands_1) * 0.125);
  vec3 rgb = (((coarse * 0.5) + (vec3(rgba8.x, ((signed8.y * 0.5) + 0.5), ((s16.x * 0.5) + 0.5)) * 0.4)) + vec3((banded * 0.1)));
  _ret = vec4(clamp((rgb + vec3(edge)), vec3(0.0), vec3(1.0)), rgba8.w);
}
