#version 300 es
precision highp float;
precision highp int;

struct Uniforms {
  float time;
  vec2 resolution;
  float twist;
};
layout(std140) uniform U_block_ {
  Uniforms U;
};
in vec2 uv;
layout(location = 0) out vec4 _ret;

void main() {
  float _cse0 = (((uv.x * 2.0) - 1.0) * (U.resolution.x / U.resolution.y));
  float _cse1 = ((uv.y * 2.0) - 1.0);
  float _v0 = length(vec2(_cse0, _cse1));
  float _v1 = ((0.3 / max(_v0, 0.001)) + (U.time * 1.4));
  _ret = vec4((((mix(vec3(1.0, 0.62, 0.28), vec3(0.42, 0.3, 0.55), ((sin((_v1 * 0.9)) * 0.5) + 0.5)) * ((smoothstep(-0.6, 0.6, (sin((((atan(_cse1, _cse0) / 3.14159265) + ((_v1 * U.twist) * 0.08)) * 12.566)) * sin((_v1 * 9.4248)))) * 0.55) + 0.35)) * smoothstep(0.0, 0.55, _v0)) * clamp((1.15 - (_v0 * 0.35)), 0.0, 1.0)), 1.0);
}
