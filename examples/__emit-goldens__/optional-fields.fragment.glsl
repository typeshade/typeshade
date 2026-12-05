#version 300 es
precision highp float;
precision highp int;

struct _opt_vec2_f32_ {
  vec2 value;
  bool present;
};

struct _opt_f32_ {
  float value;
  bool present;
};

struct Hit {
  float t;
  _opt_vec2_f32_ normal;
  _opt_f32_ radius;
};
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float shadeOf(Hit h, vec2 light) {
  float _cse0 = mix(0.0, h.radius.value, h.radius.present);
  if (h.normal.present) {
    return (max(dot(h.normal.value, light), 0.0) + (_cse0 * 0.1));
  }
  return ((h.t * 0.5) + _cse0);
}

float clampTo(float x, _opt_f32_ limit) {
  if ((limit.present == false)) {
    return x;
  }
  return min(x, limit.value);
}

float sampleAll(_opt_f32_[4] samples) {
  float s_1 = mix(0.0, samples[0].value, samples[0].present);
  float s_2 = (s_1 + mix(0.0, samples[1].value, samples[1].present));
  float s_3 = (s_2 + mix(0.0, samples[2].value, samples[2].present));
  float s_4 = (s_3 + mix(0.0, samples[3].value, samples[3].present));
  return s_4;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  float _cse0 = (p.x / size._value_.x);
  float _cse1 = (1.0 - (p.y / size._value_.y));
  vec2 uv = vec2(_cse0, _cse1);
  vec2 o = ((uv * 2.0) - vec2(1.0, 1.0));
  vec2 _i1a0 = (o - vec2(0.0, 2.0));
  vec2 _cse2 = vec2(0.0, 1.0);
  Hit _i1ret = Hit(0.0, _opt_vec2_f32_(vec2(0.0), false), _opt_f32_(0.0, false));
  float _i1_b = dot(_i1a0, _cse2);
  float _i1_c = (dot(_i1a0, _i1a0) - 0.25);
  float _i1_disc = ((_i1_b * _i1_b) - _i1_c);
  _opt_vec2_f32_ _cse3 = _opt_vec2_f32_(vec2(0.0, 0.0), false);
  Hit _i1_h = Hit(1000.0, _cse3, _opt_f32_(0.5, true));
  if ((_i1_disc < 0.0)) {
    _i1ret = _i1_h;
  } else {
    float _i1_t = ((-_i1_b) - sqrt(_i1_disc));
    if ((_i1_t < 0.0)) {
      _i1_h.t = 0.0;
      _i1ret = _i1_h;
    } else {
      _i1_h.t = _i1_t;
      _i1_h.normal = _opt_vec2_f32_(normalize((_i1a0 + (_cse2 * _i1_t))), true);
      _i1ret = _i1_h;
    }
  }
  Hit hit = _i1ret;
  _opt_f32_ _cse4 = _opt_f32_(0.0, false);
  Hit flat_ = Hit(_cse0, _cse3, _cse4);
  float r = shadeOf(hit, normalize(vec2(0.3, 1.0)));
  float g = shadeOf(flat_, _cse2);
  _opt_f32_[4] samples = _opt_f32_[4](_opt_f32_(_cse0, true), _cse4, _opt_f32_(_cse1, true), _cse4);
  float b = (clampTo(sampleAll(samples), _opt_f32_(0.75, true)) + clampTo((_cse0 * 0.1), _cse4));
  _ret = vec4(r, g, b, 1.0);
}
