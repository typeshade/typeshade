import type { DocTexts } from '../../types.js';

export const VECTOR_TEXTS: DocTexts = {
  vec2: 'Builds a `vec2` from the scalars `x` and `y`, or broadcasts the single scalar `value` to both components.',
  vec3: 'Builds a `vec3` from the scalars `x`, `y` and `z`, from `xy` and `z`, from `x` and `yz`, or broadcasts the single scalar `value` to all three components.',
  vec4: 'Builds a `vec4` from the scalars `x`, `y`, `z` and `w`, from vectors and scalars such as `xyz` and `w` or `xy` and `zw`, or broadcasts the single scalar `value` to all four components.',
  vec2f:
    'A two-component vector of `f32`, same type as `vec2`. Built from lanes such as `x` and `y`, or from `value`, a scalar or a vector of another element kind.',
  vec3f:
    'A three-component vector of `f32`, same type as `vec3`. Built from lanes such as `x` and `y`, or from `value`, a scalar or a vector of another element kind.',
  vec4f:
    'A four-component vector of `f32`, same type as `vec4`. Built from lanes such as `x` and `y`, or from `value`, a scalar or a vector of another element kind.',
  vec2i:
    'Builds a `vec2i` from two `i32` scalars `x` and `y`, broadcasts the `i32` scalar `value`, or converts `value`, a `vec2` of a different element kind.',
  vec3i:
    'Builds a `vec3i` from three `i32` scalars `x`, `y` and `z`, a `vec2i` `xy` and a scalar `z`, broadcasts the `i32` scalar `value`, or converts `value`, a `vec3` of a different element kind.',
  vec4i:
    'Builds a `vec4i` from four `i32` scalars `x`, `y`, `z` and `w`, a `vec3i` `xyz` and a scalar `w`, a `vec2i` `xy` and two scalars `z` and `w`, broadcasts the `i32` scalar `value`, or converts `value`, a `vec4` of a different element kind.',
  vec2u:
    'Builds a `vec2u` from two `u32` scalars `x` and `y`, broadcasts the `u32` scalar `value`, or converts `value`, a `vec2` of a different element kind.',
  vec3u:
    'Builds a `vec3u` from three `u32` scalars `x`, `y` and `z`, a `vec2u` `xy` and a scalar `z`, broadcasts the `u32` scalar `value`, or converts `value`, a `vec3` of a different element kind.',
  vec4u:
    'Builds a `vec4u` from four `u32` scalars `x`, `y`, `z` and `w`, a `vec3u` `xyz` and a scalar `w`, a `vec2u` `xy` and two scalars `z` and `w`, broadcasts the `u32` scalar `value`, or converts `value`, a `vec4` of a different element kind.',
  vec2b:
    'Builds a `vec2b` from two `bool` scalars `x` and `y`, broadcasts the `bool` `value`, or converts `value`, a `vec2` of a different element kind (nonzero is true). A comparison of two `vec2` values yields one.',
  vec3b:
    'Builds a `vec3b` from three `bool` scalars `x`, `y` and `z`, a `vec2b` `xy` and a scalar `z`, broadcasts the `bool` `value`, or converts `value`, a `vec3` of a different element kind. A comparison of two `vec3` values yields one.',
  vec4b:
    'Builds a `vec4b` from four `bool` scalars `x`, `y`, `z` and `w`, a `vec3b` `xyz` and a scalar `w`, a `vec2b` `xy` and two scalars `z` and `w`, broadcasts the `bool` `value`, or converts `value`, a `vec4` of a different element kind. A comparison of two `vec4` values yields one.',
  vec2f64:
    'Builds a `vec2f64` from two `f64` scalars `x` and `y`, broadcasts the `f64` scalar `value`, or converts `value`, a `vec2` of a different element kind; emulated in software on both GPU targets.',
  vec3f64:
    'Builds a `vec3f64` from three `f64` scalars `x`, `y` and `z`, a `vec2f64` `xy` and a scalar `z`, broadcasts the `f64` scalar `value`, or converts `value`, a `vec3` of a different element kind; emulated in software on both GPU targets.',
  vec4f64:
    'Builds a `vec4f64` from four `f64` scalars `x`, `y`, `z` and `w`, a `vec3f64` `xyz` and a scalar `w`, a `vec2f64` `xy` and two scalars `z` and `w`, broadcasts the `f64` scalar `value`, or converts `value`, a `vec4` of a different element kind; emulated in software on both GPU targets.',
};
