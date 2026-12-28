#version 300 es
precision highp float;
precision highp int;

struct _opt_f32_ {
  float value;
  bool present;
};

struct Sample {
  _opt_f32_ value;
};

struct _opt3_f32_ {
  float value;
  bool present;
  bool isNull;
};

struct _opt_Sample_ {
  Sample value;
  bool present;
};
_opt_Sample_ fs_opt;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
_opt3_f32_ _opt_widen_struct_n9_opt_f32_2_f32_fs_opt_value_value() {
  return _opt3_f32_(fs_opt.value.value.value, fs_opt.value.value.present, true);
}
layout(location = 0) out vec4 color;

void main() {
  vec4 p = gl_FragCoord;
  float _cse0 = (p.x / size._value_.x);
  _opt_Sample_ _i1ret = _opt_Sample_(Sample(_opt_f32_(0.0, false)), false);
  _opt_f32_ _cse1 = _opt_f32_(0.0, false);
  if ((_cse0 < 0.333)) {
    _i1ret = _opt_Sample_(Sample(_cse1), false);
  } else {
    _opt_f32_ _sel0;
    if ((_cse0 < 0.666)) {
      _sel0 = _cse1;
    } else {
      _sel0 = _opt_f32_(_cse0, true);
    }
    _opt_f32_ _i1_a0 = _sel0;
    Sample _i1_self_ = Sample(_i1_a0);
    _i1ret = _opt_Sample_(_i1_self_, true);
  }
  fs_opt = _i1ret;
  _opt3_f32_ _sel1;
  if (fs_opt.present) {
    _sel1 = _opt_widen_struct_n9_opt_f32_2_f32_fs_opt_value_value();
  } else {
    _sel1 = _opt3_f32_(0.0, false, false);
  }
  _opt3_f32_ value = _sel1;
  bool _gv0 = (value.present == false);
  vec3 _i2ret = mix(mix(vec3(0.1, 0.1, value.value), vec3(0.1, 0.8, 0.1), bvec3((_gv0 && value.isNull))), vec3(0.8, 0.1, 0.1), bvec3((_gv0 && (value.isNull == false))));
  color = vec4(_i2ret, 1.0);
}
