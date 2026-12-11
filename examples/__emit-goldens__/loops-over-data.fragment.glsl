#version 300 es
precision highp float;
precision highp int;

struct Frame {
  int steps;
  int depth;
};
const float[3] WEIGHTS = float[3](0.25, 0.5, 0.25);
layout(std140) uniform frame_block_ {
  Frame frame;
};

layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float march(vec2 uv, int steps) {
  float _licm0 = length((uv - vec2(0.5, 0.5)));
  float acc = 0.0;
  float _cse0 = float(steps);
  for (int i = 0; (i < steps); i = (i + 1)) {
    float t = ((float(i) + 0.5) / _cse0);
    float d = abs((_licm0 - (t * 0.5)));
    acc += (exp(((-d) * 60.0)) / _cse0);
  }
  return acc;
}

int leaves(int depth) {
  int[16] stack = int[16](0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  int sp = 1;
  stack[0] = depth;
  int count = 0;
  for (int _w = 0; (sp > 0); _w = (_w + 1)) {
    sp -= 1;
    int d = stack[sp];
    if (((d <= 0) || (sp >= 14))) {
      count += 1;
    } else {
      int _gv0 = (d - 1);
      stack[sp] = _gv0;
      stack[(sp + 1)] = _gv0;
      sp += 2;
    }
  }
  return count;
}

float isqrt(float x) {
  float a = max(x, 0.0);
  float r = max(a, 1.0);
  for (int _w = 0; true; _w = (_w + 1)) {
    float next = (0.5 * (r + (a / r)));
    if ((abs((next - r)) < 0.0001)) {
      break;
    }
    r = next;
  }
  return r;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  float _cse1 = (p.x / size._value_.x);
  vec2 uv = vec2(_cse1, (1.0 - (p.y / size._value_.y)));
  float ring = march(uv, frame.steps);
  float n = float(leaves(frame.depth));
  float _u0_w = WEIGHTS[0u];
  float _cse0 = (_cse1 * 4.0);
  float s_1 = ((_u0_w * isqrt(_cse0)) * 0.5);
  float _u1_w = WEIGHTS[1u];
  float s_2 = (s_1 + ((_u1_w * isqrt((_cse0 + 1.0))) * 0.5));
  float _u2_w = WEIGHTS[2u];
  float s_3 = (s_2 + ((_u2_w * isqrt((_cse0 + 2.0))) * 0.5));
  _ret = vec4(ring, fract((n / 7.0)), s_3, 1.0);
}
