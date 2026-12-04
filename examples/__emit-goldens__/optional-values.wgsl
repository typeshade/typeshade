struct Hit {
  t: f32,
  normal: vec2<f32>,
}

struct _opt_f32_ {
  value: f32,
  present: bool,
}

struct _opt_Hit_ {
  value: Hit,
  present: bool,
}

struct _opt_vec2_f32_ {
  value: vec2<f32>,
  present: bool,
}

@group(0) @binding(0) var<uniform> size: vec2<f32>;

fn root_into(_dst: ptr<function, _opt_f32_>, x: f32) {
  if ((x < 0.0)) {
    (*_dst) = _opt_f32_(0.0, false);
    return;
  }
  (*_dst) = _opt_f32_(sqrt(x), true);
}

@fragment
fn fs(@builtin(position) p: vec4<f32>) -> @location(0) vec4<f32> {
  let _cse0 = (p.x / size.x);
  let _cse1 = (1.0 - (p.y / size.y));
  let uv = vec2<f32>(_cse0, _cse1);
  let x = ((_cse0 * 2.0) - 1.0);
  var _cse2: _opt_f32_ = _opt_f32_(0.0, false);
  var shade: _opt_f32_;
  if ((_cse1 > 0.5)) {
    shade = _opt_f32_(_cse1, true);
  } else {
    shade = _cse2;
  }
  var _gv0: _opt_f32_;
  root_into(&_gv0, x);
  let _i5ret = select(_gv0.value, 0.0, (_gv0.present == false));
  let _i6ret = select((_cse0 * 0.5), 0.0, (true == false));
  let r = (_i5ret + _i6ret);
  var _i1ret: _opt_f32_;
  if ((_cse1 <= 0.0)) {
    _i1ret = _cse2;
  } else {
    _i1ret = _opt_f32_((_cse1 * 0.5), true);
  }
  var _i2ret: f32;
  if ((_gv0.present && _i1ret.present)) {
    _i2ret = min(_gv0.value, _i1ret.value);
  } else {
    var _sel0: _opt_f32_;
    if (_gv0.present) {
      _sel0 = _gv0;
    } else {
      _sel0 = _i1ret;
    }
    var _i2_opt: _opt_f32_ = _sel0;
    _i2ret = select(1000.0, _i2_opt.value, _i2_opt.present);
  }
  let g = (_i2ret * select(0.25, shade.value, shade.present));
  let o = ((uv * 2.0) - vec2<f32>(1.0, 1.0));
  let _i3a0 = (o - vec2<f32>(0.0, 2.0));
  let _i3a1 = vec2<f32>(0.0, 1.0);
  var _i3ret: _opt_Hit_;
  let _i3_b = dot(_i3a0, _i3a1);
  let _i3_c = (dot(_i3a0, _i3a0) - 0.25);
  let _i3_disc = ((_i3_b * _i3_b) - _i3_c);
  let _cse4 = vec2<f32>(0.0, 0.0);
  var _cse3: _opt_Hit_ = _opt_Hit_(Hit(0.0, _cse4), false);
  if ((_i3_disc < 0.0)) {
    _i3ret = _cse3;
  } else {
    let _i3_t = ((-_i3_b) - sqrt(_i3_disc));
    if ((_i3_t < 0.0)) {
      _i3ret = _cse3;
    } else {
      var _i3_h: Hit = Hit(_i3_t, normalize((_i3a0 + (_i3a1 * _i3_t))));
      _i3ret = _opt_Hit_(_i3_h, true);
    }
  }
  var hit: _opt_Hit_ = _i3ret;
  let _i4ret = select(0.0, hit.value.t, hit.present);
  let n = select(_cse4, hit.value.normal, hit.present);
  return vec4<f32>(r, g, ((_i4ret * 0.5) + (n.x * 0.25)), 1.0);
}
