#version 300 es
precision highp float;
precision highp int;

struct Frame {
  vec2 resolution;
  float time;
  float frame;
};

struct Ray {
  vec3 origin;
  vec3 direction;
};

struct Material {
  vec3 albedo;
  float metallic;
  float roughness;
  vec3 emission;
};

struct SDF_SdfSphere {
  Material material;
  vec3 center;
  float radius;
};

struct SDF_SdfBox {
  Material material;
  vec3 center;
  vec3 halfSize;
};

struct SDF_SdfTorus {
  Material material;
  vec3 center;
  float majorRadius;
  float minorRadius;
};

struct SDF_SdfPlane {
  Material material;
  float height;
};

struct Hit {
  float distance;
  int objectIndex;
};

struct PointLight {
  vec3 position;
  vec3 color;
  float intensity;
};

struct Scene {
  SDF_SdfSphere redSphere;
  SDF_SdfBox blueBox;
  SDF_SdfTorus goldTorus;
  SDF_SdfPlane ground;
  PointLight light;
};

struct Renderer {
  Scene scene;
};
const float SURFACE_EPSILON = 0.001;
const float RAY_EPSILON = 0.003;
const float MAX_DISTANCE = 40.0;
const int MAX_STEPS = 96;
const int MAX_BOUNCES = 3;
const int SAMPLES_PER_PIXEL = 2;
Ray Renderer_trace_ray;
Ray Renderer_trace_i18_shadowRay;
Renderer fs_i20_self_;
Ray fs_i24_ret;
layout(std140) uniform u_block_ {
  Frame u;
};
float _pow_odd_f32(float x, float n) {
  return (sign(x) * pow(abs(x), n));
}

float SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere(vec3 point) {
  return (length((point - fs_i20_self_.scene.redSphere.center)) - fs_i20_self_.scene.redSphere.radius);
}

float SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox(vec3 point) {
  vec3 local = (abs((point - fs_i20_self_.scene.blueBox.center)) - fs_i20_self_.scene.blueBox.halfSize);
  vec3 outside = max(local, vec3(0.0));
  float inside = min(max(local.x, max(local.y, local.z)), 0.0);
  return (length(outside) + inside);
}

float SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus(vec3 point) {
  vec3 local = (point - fs_i20_self_.scene.goldTorus.center);
  float ring = (length(vec2(local.x, local.z)) - fs_i20_self_.scene.goldTorus.majorRadius);
  return (length(vec2(ring, local.y)) - fs_i20_self_.scene.goldTorus.minorRadius);
}

Hit Scene_raymarch_fs_i20_self_scene_Renderer_trace_i18_shadowRay(float maxDistance) {
  vec3 _licm0 = Renderer_trace_i18_shadowRay.origin;
  vec3 _licm1 = Renderer_trace_i18_shadowRay.direction;
  float _licm2 = fs_i20_self_.scene.ground.height;
  float distance_ = 0.0;
  int objectIndex = -1;
  for (int step_ = 0; (step_ < MAX_STEPS); step_ = (step_ + 1)) {
    vec3 point = (_licm0 + (_licm1 * distance_));
    float _i13_closestDistance = MAX_DISTANCE;
    int _i13_closestObjectIndex = -1;
    float _i13_sphereDistance = SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere(point);
    bool _ifc0 = (_i13_sphereDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_sphereDistance, _ifc0);
    _i13_closestObjectIndex = (_ifc0 ? 0 : _i13_closestObjectIndex);
    float _i13_boxDistance = SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox(point);
    bool _ifc1 = (_i13_boxDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_boxDistance, _ifc1);
    _i13_closestObjectIndex = (_ifc1 ? 1 : _i13_closestObjectIndex);
    float _i13_torusDistance = SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus(point);
    bool _ifc2 = (_i13_torusDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_torusDistance, _ifc2);
    _i13_closestObjectIndex = (_ifc2 ? 2 : _i13_closestObjectIndex);
    float _i13_groundDistance = (point.y - _licm2);
    bool _ifc3 = (_i13_groundDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_groundDistance, _ifc3);
    _i13_closestObjectIndex = (_ifc3 ? 3 : _i13_closestObjectIndex);
    float _i13ret_distance = _i13_closestDistance;
    int _i13ret_objectIndex = _i13_closestObjectIndex;
    if ((_i13ret_distance < SURFACE_EPSILON)) {
      objectIndex = _i13ret_objectIndex;
      return Hit(distance_, objectIndex);
    }
    distance_ = (distance_ + _i13ret_distance);
    if ((distance_ > maxDistance)) {
      break;
    }
  }
  return Hit(-1.0, objectIndex);
}

Hit Scene_raymarch_fs_i20_self_scene_Renderer_trace_ray(float maxDistance) {
  vec3 _licm0 = Renderer_trace_ray.origin;
  vec3 _licm1 = Renderer_trace_ray.direction;
  float _licm2 = fs_i20_self_.scene.ground.height;
  float distance_ = 0.0;
  int objectIndex = -1;
  for (int step_ = 0; (step_ < MAX_STEPS); step_ = (step_ + 1)) {
    vec3 point = (_licm0 + (_licm1 * distance_));
    float _i13_closestDistance = MAX_DISTANCE;
    int _i13_closestObjectIndex = -1;
    float _i13_sphereDistance = SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere(point);
    bool _ifc0 = (_i13_sphereDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_sphereDistance, _ifc0);
    _i13_closestObjectIndex = (_ifc0 ? 0 : _i13_closestObjectIndex);
    float _i13_boxDistance = SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox(point);
    bool _ifc1 = (_i13_boxDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_boxDistance, _ifc1);
    _i13_closestObjectIndex = (_ifc1 ? 1 : _i13_closestObjectIndex);
    float _i13_torusDistance = SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus(point);
    bool _ifc2 = (_i13_torusDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_torusDistance, _ifc2);
    _i13_closestObjectIndex = (_ifc2 ? 2 : _i13_closestObjectIndex);
    float _i13_groundDistance = (point.y - _licm2);
    bool _ifc3 = (_i13_groundDistance < _i13_closestDistance);
    _i13_closestDistance = mix(_i13_closestDistance, _i13_groundDistance, _ifc3);
    _i13_closestObjectIndex = (_ifc3 ? 3 : _i13_closestObjectIndex);
    float _i13ret_distance = _i13_closestDistance;
    int _i13ret_objectIndex = _i13_closestObjectIndex;
    if ((_i13ret_distance < SURFACE_EPSILON)) {
      objectIndex = _i13ret_objectIndex;
      return Hit(distance_, objectIndex);
    }
    distance_ = (distance_ + _i13ret_distance);
    if ((distance_ > maxDistance)) {
      break;
    }
  }
  return Hit(-1.0, objectIndex);
}

vec3 Renderer_trace_fs_i20_self_fs_i24_ret(float seed0) {
  vec3 _licm0 = vec3(0.12, 0.17, 0.28);
  vec3 _licm1 = vec3(0.55, 0.72, 0.95);
  float _licm2 = fs_i20_self_.scene.ground.height;
  vec3 _licm3 = fs_i20_self_.scene.light.position;
  vec3 _licm4 = vec3(0.04);
  vec3 _licm5 = fs_i20_self_.scene.light.color;
  float _licm6 = fs_i20_self_.scene.light.intensity;
  vec3 _licm7 = vec3(0.0, 1.0, 0.0);
  vec3 _licm8 = vec3(1.0, 0.0, 0.0);
  Renderer_trace_ray = fs_i24_ret;
  vec3 _cse0 = vec3(1.0);
  vec3 throughput = _cse0;
  vec3 radiance = vec3(0.0);
  float seed = seed0;
  vec3 _cse1 = vec3(0.0015, 0.0, 0.0);
  vec3 _cse2 = vec3(0.0, 0.0015, 0.0);
  vec3 _cse3 = vec3(0.0, 0.0, 0.0015);
  for (int bounce = 0; (bounce < MAX_BOUNCES); bounce = (bounce + 1)) {
    Hit hit = Scene_raymarch_fs_i20_self_scene_Renderer_trace_ray(MAX_DISTANCE);
    if (((hit.objectIndex >= 0) == false)) {
      float _i19_skyFactor = max(Renderer_trace_ray.direction.y, 0.0);
      vec3 _i19ret = mix(_licm0, _licm1, _i19_skyFactor);
      radiance += (throughput * _i19ret);
      break;
    }
    vec3 point = (Renderer_trace_ray.origin + (Renderer_trace_ray.direction * hit.distance));
    int _i14a1 = hit.objectIndex;
    vec3 _i14ret = vec3(0.0);
    if ((_i14a1 == 0)) {
      float _i14_dx = (SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere((point + _cse1)) - SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere((point - _cse1)));
      float _i14_dy = (SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere((point + _cse2)) - SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere((point - _cse2)));
      float _i14_dz = (SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere((point + _cse3)) - SDF_SdfSphere_distanceTo_fs_i20_self_scene_redSphere((point - _cse3)));
      vec3 _i14_ret = normalize(vec3(_i14_dx, _i14_dy, _i14_dz));
      _i14ret = _i14_ret;
    } else {
      if ((_i14a1 == 1)) {
        float _i14_dx_ = (SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox((point + _cse1)) - SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox((point - _cse1)));
        float _i14_dy_ = (SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox((point + _cse2)) - SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox((point - _cse2)));
        float _i14_dz_ = (SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox((point + _cse3)) - SDF_SdfBox_distanceTo_fs_i20_self_scene_blueBox((point - _cse3)));
        vec3 _i14_ret_ = normalize(vec3(_i14_dx_, _i14_dy_, _i14_dz_));
        _i14ret = _i14_ret_;
      } else {
        if ((_i14a1 == 2)) {
          float _i14_dx_1 = (SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus((point + _cse1)) - SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus((point - _cse1)));
          float _i14_dy_1 = (SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus((point + _cse2)) - SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus((point - _cse2)));
          float _i14_dz_1 = (SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus((point + _cse3)) - SDF_SdfTorus_distanceTo_fs_i20_self_scene_goldTorus((point - _cse3)));
          vec3 _i14_ret_1 = normalize(vec3(_i14_dx_1, _i14_dy_1, _i14_dz_1));
          _i14ret = _i14_ret_1;
        } else {
          float _i14_dx_2 = (((point + _cse1).y - _licm2) - ((point - _cse1).y - _licm2));
          float _i14_dy_2 = (((point + _cse2).y - _licm2) - ((point - _cse2).y - _licm2));
          float _i14_dz_2 = (((point + _cse3).y - _licm2) - ((point - _cse3).y - _licm2));
          vec3 _i14_ret_2 = normalize(vec3(_i14_dx_2, _i14_dy_2, _i14_dz_2));
          _i14ret = _i14_ret_2;
        }
      }
    }
    vec3 normal = _i14ret;
    int _i16a1 = hit.objectIndex;
    Material _i16ret = Material(vec3(0.0), 0.0, 0.0, vec3(0.0));
    if ((_i16a1 == 0)) {
      _i16ret = fs_i20_self_.scene.redSphere.material;
    } else {
      if ((_i16a1 == 1)) {
        _i16ret = fs_i20_self_.scene.blueBox.material;
      } else {
        if ((_i16a1 == 2)) {
          _i16ret = fs_i20_self_.scene.goldTorus.material;
        } else {
          _i16ret = fs_i20_self_.scene.ground.material;
        }
      }
    }
    Material material = _i16ret;
    vec3 _i18_viewDirection = (-Renderer_trace_ray.direction);
    vec3 _gv0 = (_licm3 - point);
    vec3 _gv3 = normalize(_gv0);
    float _i18_visibility = 0.0;
    float _i18_distanceToLight = length(_gv0);
    vec3 _gv1 = (point + (normal * RAY_EPSILON));
    Renderer_trace_i18_shadowRay = Ray(_gv1, _gv3);
    Hit _i18_shadowHit = Scene_raymarch_fs_i20_self_scene_Renderer_trace_i18_shadowRay(_i18_distanceToLight);
    bool _i18_ret = ((_i18_shadowHit.objectIndex >= 0) == false);
    _i18_visibility = mix(_i18_visibility, 1.0, _i18_ret);
    float _i18_ndl = max(dot(normal, _gv3), 0.0);
    vec3 _i18_diffuse = ((material.albedo * (1.0 - material.metallic)) * _i18_ndl);
    vec3 _i18_halfDirection = normalize((_gv3 + _i18_viewDirection));
    float _gv2 = (1.0 - material.roughness);
    float _i18_shininess = mix(16.0, 128.0, _gv2);
    float _i18_specular = pow(max(dot(normal, _i18_halfDirection), 0.0), _i18_shininess);
    vec3 _i18_baseReflectance = mix(_licm4, material.albedo, material.metallic);
    vec3 _i18_fresnel = (_i18_baseReflectance + ((_cse0 - _i18_baseReflectance) * _pow_odd_f32((1.0 - max(dot(normal, _i18_viewDirection), 0.0)), 5.0)));
    vec3 _i18_ret_ = (_i18_diffuse + (_i18_fresnel * _i18_specular));
    float _i18_distanceSquared = max(dot(_gv0, _gv0), 1.0);
    vec3 _i18_ret_1 = (_licm5 * (_licm6 / _i18_distanceSquared));
    vec3 _i18ret = (material.emission + ((_i18_visibility * _i18_ret_1) * _i18_ret_));
    radiance += (throughput * _i18ret);
    seed = (seed + 7.13);
    float _i21_r1 = fract((sin(seed) * 43758.5453123));
    float _i21_r2 = fract((sin((seed + 17.13)) * 43758.5453123));
    float _i21_phi = (6.2831853 * _i21_r1);
    float _i21_radius = sqrt(_i21_r2);
    vec3 _i21_tangent = normalize(cross(mix(_licm8, _licm7, bvec3((abs(normal.x) > 0.9))), normal));
    vec3 _i21_bitangent = cross(normal, _i21_tangent);
    vec3 _i21ret = normalize((((_i21_tangent * (cos(_i21_phi) * _i21_radius)) + (_i21_bitangent * (sin(_i21_phi) * _i21_radius))) + (normal * sqrt((1.0 - _i21_r2)))));
    vec3 _i22a0 = Renderer_trace_ray.direction;
    vec3 reflectedDirection = (_i22a0 - (normal * (2.0 * dot(_i22a0, normal))));
    float bounceAmount = (material.metallic + (_gv2 * 0.25));
    vec3 nextDirection = normalize(mix(_i21ret, reflectedDirection, bounceAmount));
    throughput = (throughput * (mix(material.albedo, _cse0, material.metallic) * 0.65));
    Renderer_trace_ray = Ray(_gv1, nextDirection);
  }
  return radiance;
}
in vec2 ndc;
layout(location = 0) out vec4 _ret;

void main() {
  vec2 _licm0 = ndc;
  vec2 _licm1 = u.resolution;
  float _licm2 = u.frame;
  vec2 _licm3 = vec2(0.5);
  vec2 _licm4 = vec2(12.9898, 78.233);
  vec2 _licm5 = vec2(39.346, 11.135);
  vec3 _licm6 = vec3(0.0, 1.0, 0.0);
  vec2 _licm7 = vec2(17.17, 73.19);
  float _i23a0 = u.time;
  float _lc0 = (_i23a0 * 0.17);
  vec3 _i23_a0 = vec3((sin(_lc0) * 6.2), (2.0 + (sin((_i23a0 * 0.31)) * 0.12)), (cos(_lc0) * 6.2));
  vec3 _i23_a1 = vec3(0.0, 0.6, -1.8);
  vec3 _i17_a0 = vec3(-1.15, 0.2, -1.7);
  vec3 _cse0 = vec3(0.0);
  Material _i17_a2 = Material(vec3(0.78, 0.12, 0.08), 0.0, 0.4, _cse0);
  SDF_SdfSphere _i17_self_1 = SDF_SdfSphere(_i17_a2, _i17_a0, 1.0);
  vec3 _i17_a0_ = vec3(1.05, 0.25, -2.0);
  vec3 _i17_a1 = vec3(0.75, 0.75, 0.75);
  Material _i17_a2_ = Material(vec3(0.08, 0.3, 0.84), 0.2, 0.3, _cse0);
  SDF_SdfBox _i17_self_2 = SDF_SdfBox(_i17_a2_, _i17_a0_, _i17_a1);
  vec3 _i17_a0_1 = vec3(0.0, 1.35, -2.9);
  Material _i17_a3 = Material(vec3(0.95, 0.65, 0.1), 0.9, 0.12, _cse0);
  SDF_SdfTorus _i17_self_3 = SDF_SdfTorus(_i17_a3, _i17_a0_1, 0.72, 0.24);
  Material _i17_a1_ = Material(vec3(0.68, 0.72, 0.8), 0.0, 0.92, _cse0);
  SDF_SdfPlane _i17_self_4 = SDF_SdfPlane(_i17_a1_, -1.0);
  vec3 _i17_a0_2 = vec3(-2.5, 4.8, 2.0);
  vec3 _i17_a1_1 = vec3(1.0, 0.88, 0.72);
  PointLight _i17_self_5 = PointLight(_i17_a0_2, _i17_a1_1, 70.0);
  Scene _i17_self_ = Scene(_i17_self_1, _i17_self_2, _i17_self_3, _i17_self_4, _i17_self_5);
  fs_i20_self_ = Renderer(_i17_self_);
  vec3 color = _cse0;
  vec3 _licm8 = normalize((_i23_a1 - _i23_a0));
  float _licm9 = tan(0.5);
  vec2 _licm10 = (((_licm0 * 0.5) + _licm3) * _licm1);
  float _licm11 = (_licm2 * 0.71);
  float _licm12 = (_licm2 * 1.17);
  vec3 _licm13 = normalize(cross(_licm8, _licm6));
  float _licm14 = (_licm2 * 11.3);
  float _licm15 = (dot(_licm10, _licm4) + _licm11);
  float _licm16 = (dot(_licm10, _licm5) + _licm12);
  vec3 _licm17 = cross(_licm13, _licm8);
  float _licm18 = (dot(_licm10, _licm7) + _licm14);
  for (int sample_ = 0; (sample_ < SAMPLES_PER_PIXEL); sample_ = (sample_ + 1)) {
    float _gv0 = float(sample_);
    vec2 _i24_jitter = vec2((fract((sin((_licm15 + (_gv0 * 19.17))) * 43758.5453123)) - 0.5), (fract((sin((_licm16 + (_gv0 * 7.91))) * 43758.5453123)) - 0.5));
    vec2 _i24_sampleNdc = (_licm0 + vec2(((_i24_jitter.x * 2.0) / _licm1.x), ((_i24_jitter.y * 2.0) / _licm1.y)));
    float _gv1 = ((_i24_sampleNdc.x * _licm1.x) / _licm1.y);
    vec3 _i24_direction = normalize(((_licm8 + ((_licm13 * _gv1) * _licm9)) + ((_licm17 * _i24_sampleNdc.y) * _licm9)));
    fs_i24_ret = Ray(_i23_a0, _i24_direction);
    float _i24_seed = (_licm18 + (_gv0 * 3.7));
    vec3 _i24ret = Renderer_trace_fs_i20_self_fs_i24_ret(_i24_seed);
    color += _i24ret;
  }
  vec3 _i25a0 = (color / float(SAMPLES_PER_PIXEL));
  vec3 _i25_mapped = (_i25a0 / (_i25a0 + vec3(1.0)));
  vec3 _i25ret = pow(_i25_mapped, vec3(0.45454545454545453));
  color = _i25ret;
  _ret = vec4(color, 1.0);
}
