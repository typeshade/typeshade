#version 300 es
precision highp float;
precision highp int;

layout(location = 0) out vec4 _ret;

void main() {
  _ret = vec4(0.2, 0.6, 1.0, 1.0);
}
