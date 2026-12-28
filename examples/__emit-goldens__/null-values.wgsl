struct Color {
  @location(0) color: vec4<f32>,
}

struct _opt_f32_ {
  value: f32,
  present: bool,
}

struct Sample {
  value: _opt_f32_,
}

struct _opt3_f32_ {
  value: f32,
  present: bool,
  isNull: bool,
}

struct _opt_Sample_ {
  value: Sample,
  present: bool,
}

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn _opt_widen_struct_n9_opt_f32_2_f32__into(_dst: ptr<function, _opt3_f32_>, v0: ptr<function, _opt_f32_>) {
  (*_dst) = _opt3_f32_((*v0).value, (*v0).present, true);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> Color {
  let _cse0 = (p.x / size.x);
  var _i1ret: _opt_Sample_;
  var _cse1: _opt_f32_ = _opt_f32_(0.0, false);
  if ((_cse0 < 0.333)) {
    _i1ret = _opt_Sample_(Sample(_cse1), false);
  } else {
    var _sel0: _opt_f32_;
    if ((_cse0 < 0.666)) {
      _sel0 = _cse1;
    } else {
      _sel0 = _opt_f32_(_cse0, true);
    }
    var _i1_a0: _opt_f32_ = _sel0;
    var _i1_self_: Sample = Sample(_i1_a0);
    _i1ret = _opt_Sample_(_i1_self_, true);
  }
  var _opt: _opt_Sample_ = _i1ret;
  var _sel1: _opt3_f32_;
  if (_opt.present) {
    _opt_widen_struct_n9_opt_f32_2_f32__into(&_sel1, &_opt.value.value);
  } else {
    _sel1 = _opt3_f32_(0.0, false, false);
  }
  var value: _opt3_f32_ = _sel1;
  let _gv0 = (value.present == false);
  let _i2ret = select(select(vec3<f32>(0.1, 0.1, value.value), vec3<f32>(0.1, 0.8, 0.1), (_gv0 && value.isNull)), vec3<f32>(0.8, 0.1, 0.1), (_gv0 && (value.isNull == false)));
  return Color(vec4<f32>(_i2ret, 1.0));
}
