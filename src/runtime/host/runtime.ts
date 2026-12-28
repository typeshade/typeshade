// Implements: Rule 11.7 (docs/language-design.md; traced in reqs/).

import type { ConsoleEvent } from '../../core/console.js';
import { printConsole } from '../../core/console-print.js';

export { createCodegenRuntime, withFullTables } from '../../core/cpu-codegen-full-runtime.js';
export { cpuForm } from '../../core/cpu-form.js';
export { createHostRuntime } from '../../core/cpu-codegen-host-runtime.js';
export { type CodegenRuntime } from '../../core/cpu-codegen-runtime.js';
export { callCompute } from './entry-program.js';
export {
  type ComputeEntry,
  type DrawBinding,
  type EntryBinding,
  type GeneratedCpu,
  type HandleBinding,
  type Layout,
} from '../../core/host-entry.js';
export { callDraw } from './draw.js';
export { refuseHostCall } from '../../core/host-call-refusal.js';
export type { FragmentEntry } from '../../core/fragment-entry.js';
export {
  callKernel,
  type KernelFace,
  type KernelParam,
  type KernelLoop,
} from '../../core/host-kernel.js';
export { callMadeKernel } from '../../core/host-kernel-made.js';
export { siteWanted, siteWantedFor } from '../../core/host-kernel/site-wanted.js';
export { configure } from '../../core/resident.js';
export type { Pack } from '../../core/manifest-types.js';
export type { Texture } from '../resources.js';
export { exportedBinding, structResults, type Buffer, type Uniform } from '../resource.js';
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
} from '../host-types.js';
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
} from '../../core/host-values.js';

export { arityRange } from '../../core/host-defaults.js';

export function hostConsole(e: ConsoleEvent): void {
  printConsole(e, 'CPU');
}
