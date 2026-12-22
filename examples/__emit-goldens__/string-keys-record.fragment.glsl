#version 300 es
precision highp float;
precision highp int;

const float[3] GAIN = float[3](0.5, 1.0, 1.5);
float[3] fs_by;
float gain_fs_by(uint c, float x) {
  float _cse0 = ((x * GAIN[c]) * fs_by[c]);
  switch (c) {
    case 2u: {
      return _cse0;
    }
    case 1u: {
      return _cse0;
    }
    default: {
      return _cse0;
    }
  }
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  uint c = ((p.x < 16.0) ? 2u : ((p.x < 32.0) ? 1u : 0u));
  fs_by = float[3](0.5, 0.5, 0.5);
  _ret = vec4(gain_fs_by(c, 1.0), 0.25, 0.5, 1.0);
}
