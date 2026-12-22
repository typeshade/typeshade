#version 300 es
precision highp float;
precision highp int;

struct Sphere {
  vec3 center;
  float radius;
  vec3 color;
};
Sphere fs_red;
Sphere fs_blue;
layout(std140) uniform size_block_ {
  vec2 _value_;
} size;
float Sphere_hit_fs_blue(vec3 origin, vec3 direction) {
  vec3 offset = (origin - fs_blue.center);
  float b = dot(offset, direction);
  float c = (dot(offset, offset) - (fs_blue.radius * fs_blue.radius));
  float discriminant = ((b * b) - c);
  if ((discriminant < 0.0)) {
    return -1.0;
  }
  return ((-b) - sqrt(discriminant));
}

float Sphere_hit_fs_red(vec3 origin, vec3 direction) {
  vec3 offset = (origin - fs_red.center);
  float b = dot(offset, direction);
  float c = (dot(offset, offset) - (fs_red.radius * fs_red.radius));
  float discriminant = ((b * b) - c);
  if ((discriminant < 0.0)) {
    return -1.0;
  }
  return ((-b) - sqrt(discriminant));
}

vec3 sky(vec3 direction) {
  return mix(vec3(0.95, 0.9, 0.8), vec3(0.3, 0.5, 0.9), clamp(direction.y, 0.0, 1.0));
}
layout(location = 0) out vec4 _ret;

void main() {
  vec4 p = gl_FragCoord;
  vec2 uv = (((2.0 * p.xy) - size._value_) / size._value_.y);
  vec3 _cse0 = vec3(-0.6, -0.2, 0.0);
  vec3 _cse1 = vec3(0.9, 0.2, 0.2);
  fs_red = Sphere(_cse0, 0.8, _cse1);
  vec3 _cse2 = vec3(0.9, -0.5, 0.5);
  vec3 _cse3 = vec3(0.2, 0.4, 0.9);
  fs_blue = Sphere(_cse2, 0.5, _cse3);
  vec3 light = normalize(vec3(0.5, 1.0, 0.7));
  vec3 origin = vec3(0.0, 0.0, 3.0);
  vec3 direction = normalize(vec3(uv.x, (-uv.y), -1.5));
  float weight = 1.0;
  vec3 _cse4 = vec3(0.0, 0.0, 0.0);
  vec3 color = _cse4;
  vec3 _cse5 = vec3(0.0, 1.0, 0.0);
  for (int bounce = 0; (bounce < 2); bounce = (bounce + 1)) {
    float nearest = 1000.0;
    vec3 normal = _cse5;
    vec3 albedo = _cse4;
    float onRed = Sphere_hit_fs_red(origin, direction);
    bool _ifc0 = ((onRed > 0.001) && (onRed < nearest));
    nearest = mix(nearest, onRed, _ifc0);
    normal = mix(normal, normalize(((origin + (direction * onRed)) - _cse0)), bvec3(_ifc0));
    albedo = mix(albedo, _cse1, bvec3(_ifc0));
    float onBlue = Sphere_hit_fs_blue(origin, direction);
    bool _ifc1 = ((onBlue > 0.001) && (onBlue < nearest));
    nearest = mix(nearest, onBlue, _ifc1);
    normal = mix(normal, normalize(((origin + (direction * onBlue)) - _cse2)), bvec3(_ifc1));
    albedo = mix(albedo, _cse3, bvec3(_ifc1));
    if ((direction.y < 0.0)) {
      float onFloor = ((-1.0 - origin.y) / direction.y);
      if (((onFloor > 0.001) && (onFloor < nearest))) {
        nearest = onFloor;
        normal = _cse5;
        vec3 spot = (origin + (direction * onFloor));
        float tile = fract((0.5 * (floor((spot.x + 0.31)) + floor((spot.z + 0.17)))));
        float _lc0 = (0.35 + (0.5 * tile));
        albedo = vec3(_lc0, _lc0, _lc0);
      }
    }
    if ((nearest >= 1000.0)) {
      color += (weight * sky(direction));
      weight = 0.0;
      break;
    }
    vec3 point = (origin + (direction * nearest));
    float lit = max(dot(normal, light), 0.0);
    bool _ifc2 = ((Sphere_hit_fs_red(point, light) > 0.001) || (Sphere_hit_fs_blue(point, light) > 0.001));
    lit = mix(lit, (lit * 0.3), _ifc2);
    color += (((weight * 0.65) * albedo) * (0.2 + (0.8 * lit)));
    weight = (weight * 0.35);
    origin = point;
    direction = reflect(direction, normal);
  }
  color += (weight * sky(direction));
  _ret = vec4(sqrt(color), 1.0);
}
