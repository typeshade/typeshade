#version 300 es
precision highp float;
precision highp int;

struct Light {
  vec2 pos;
  float radius;
  vec3 color;
};
Light[3] fs_lights;
float[3] fs_d;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float[3] array_map_fs_f_fs_lights(vec2 p) {
  float[3] out_ = float[3](0.0, 0.0, 0.0);
  out_[0] = distance(fs_lights[0].pos, p);
  out_[1] = distance(fs_lights[1].pos, p);
  out_[2] = distance(fs_lights[2].pos, p);
  return out_;
}

float array_reduce_fs_f_1_fs_d() {
  float acc = fs_d[0];
  float acc_1 = min(acc, fs_d[1]);
  float acc_2 = min(acc_1, fs_d[2]);
  return acc_2;
}

void fs_f_2_fs_d_fs_lights_2(inout vec3 col, int i) {
  col += (fs_lights[2].color * (0.02 / (0.02 + (fs_d[i] * fs_d[i]))));
}

void fs_f_2_fs_d_fs_lights_1(inout vec3 col, int i) {
  col += (fs_lights[1].color * (0.02 / (0.02 + (fs_d[i] * fs_d[i]))));
}

void fs_f_2_fs_d_fs_lights_0(inout vec3 col, int i) {
  col += (fs_lights[0].color * (0.02 / (0.02 + (fs_d[i] * fs_d[i]))));
}

void array_forEach_fs_f_2_fs_d_fs_lights(inout vec3 col) {
  fs_f_2_fs_d_fs_lights_0(col, 0);
  fs_f_2_fs_d_fs_lights_1(col, 1);
  fs_f_2_fs_d_fs_lights_2(col, 2);
}

bool array_some_fs_p_fs_lights(vec2 p) {
  if ((distance(fs_lights[0].pos, p) < fs_lights[0].radius)) {
    return true;
  }
  if ((distance(fs_lights[1].pos, p) < fs_lights[1].radius)) {
    return true;
  }
  if ((distance(fs_lights[2].pos, p) < fs_lights[2].radius)) {
    return true;
  }
  return false;
}

bool array_every_fs_p_1_fs_d() {
  if (((fs_d[0] > 0.7) == false)) {
    return false;
  }
  if (((fs_d[1] > 0.7) == false)) {
    return false;
  }
  if (((fs_d[2] > 0.7) == false)) {
    return false;
  }
  return true;
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 frag = gl_FragCoord;
  vec2 p = vec2((((2.0 * frag.x) / size._value_.x) - 1.0), (1.0 - ((2.0 * frag.y) / size._value_.y)));
  fs_lights = Light[3](Light(vec2(-0.5, -0.3), 0.35, vec3(1.0, 0.45, 0.2)), Light(vec2(0.45, -0.1), 0.3, vec3(0.2, 0.6, 1.0)), Light(vec2(0.0, 0.5), 0.25, vec3(0.4, 1.0, 0.5)));
  fs_d = array_map_fs_f_fs_lights(p);
  float nearest = array_reduce_fs_f_1_fs_d();
  vec3 col = vec3(0.02, 0.02, 0.05);
  array_forEach_fs_f_2_fs_d_fs_lights(col);
  bool _ifc0 = array_some_fs_p_fs_lights(p);
  col = mix(col, mix(col, vec3(1.0), 0.15), bvec3(_ifc0));
  bool _ifc1 = array_every_fs_p_1_fs_d();
  col = mix(col, (col * 0.6), bvec3(_ifc1));
  col += vec3((1.0 - smoothstep(0.0, 0.012, abs((nearest - 0.2)))));
  _ret = vec4(col, 1.0);
}
