// Implements: Rule 11.7 (docs/language-design.md; traced in reqs/).

import type { ConsoleEvent } from './console.js';
import { printConsole } from './console-print.js';

export { createCodegenRuntime, type CodegenRuntime } from './cpu-codegen-runtime.js';
export { callCompute } from './host-entry-program.js';
export {
  type ComputeEntry,
  type DrawBinding,
  type EntryBinding,
  type GeneratedCpu,
  type HandleBinding,
  type Layout,
} from './host-entry.js';
export { callDraw, type FragmentEntry } from './host-draw.js';
export { callKernel, type KernelFace, type KernelParam, type KernelLoop } from './host-kernel.js';
export { callMadeKernel } from './host-kernel-made.js';
export { configure } from './resident.js';
export type { Pack } from './manifest-types.js';
export type { Texture } from '../runtime/resources.js';
export { exportedBinding, type Buffer, type Uniform } from '../runtime/resource.js';
export type {
  f32,
  f64,
  i32,
  u32,
  bool,
  vec2,
  vec3,
  vec4,
  vec2f,
  vec3f,
  vec4f,
  vec2i,
  vec3i,
  vec4i,
  vec2u,
  vec3u,
  vec4u,
  vec2b,
  vec3b,
  vec4b,
  vec2f64,
  vec3f64,
  vec4f64,
  vec2d,
  vec3d,
  vec4d,
  mat2x2,
  mat2x3,
  mat2x4,
  mat3x2,
  mat3x3,
  mat3x4,
  mat4x2,
  mat4x3,
  mat4x4,
  mat2,
  mat3,
  mat4,
  mat2x2f,
  mat2x3f,
  mat2x4f,
  mat3x2f,
  mat3x3f,
  mat3x4f,
  mat4x2f,
  mat4x3f,
  mat4x4f,
  array,
} from '../runtime/host-types.js';
export {
  toShader,
  fromShader,
  constantOf,
  arity,
  notCallable,
  callMember,
  fromShaderIn,
  type HostType,
  type HostNumber,
  type HostClasses,
  type MemberSpec,
} from './host-values.js';

export function hostConsole(e: ConsoleEvent): void {
  printConsole(e, 'CPU');
}
