import type { Backend } from './backend.js';
import type { ModuleDecl } from './ir/index.js';
import { emitModuleLowered } from './emit.js';
import { reflect, type Reflection } from './reflect.js';

/** Emit a ModuleDecl AND recover its pipeline reflection, BOTH derived from the SAME
 *  lowered module (`lowerForBackend(m, be)`) so the emitted string and the reflection
 *  metadata cannot desync. `.code` is byte-identical to `emitModule(m, be)`; `.reflection`
 *  is `reflect()` of the lowered module — equal to `reflect(m)` for f64-free modules
 *  (autoVars/lowerModule/cse rewrite only function BODIES). For a module using f64,
 *  fp64Lower rewrites decl TYPES too (f64 → vec2<f32>), but the BYTE layout is unchanged
 *  by construction — typeLayout gives f64 the same {size 8, align 8} as its lowered
 *  vec2<f32> slot — so reflect(m) and this reflection still report identical offsets;
 *  only the reported type STRING differs ('f64' vs 'vec2<f32>'). */
export function emitModuleWithReflection(
  m: ModuleDecl,
  be: Backend,
): { code: string; reflection: Reflection } {
  const { code, lowered } = emitModuleLowered(m, be);
  return { code, reflection: reflect(lowered) };
}
