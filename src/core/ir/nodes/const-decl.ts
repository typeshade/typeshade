import type { ShaderType } from '../types.js';
import type { Expr } from '../nodes.js';

/** A `ModuleDecl.consts` entry: a module-scope constant. For a scalar, write a plain
 *  object literal with one value per precision, for example
 *  `{ name: 'PI', type: f32T, wgslValue: 3.14159265, cpuValue: Math.PI }`: the WGSL and
 *  GLSL backends emit `wgslValue`, and the CPU backend, which runs the module in double
 *  precision, uses `cpuValue`. For a vector, array or struct constant use
 *  {@link constExpr}, which fills `valueExpr` instead. When both forms are present,
 *  `valueExpr` wins.
 *
 *  Exported from `typeshade`, `typeshade/core/ir`.
 */
export interface ConstDecl {
  readonly name: string;
  readonly type: ShaderType;
  /** Scalar value emitted by the WGSL/GLSL backends (the truncated shader
   *  constant). Used when `valueExpr` is absent; ignored otherwise. */
  readonly wgslValue: number;
  /** Scalar value used by the CPU backend, at full double precision. Used when
   *  `valueExpr` is absent; ignored otherwise. */
  readonly cpuValue: number;
  /** Optional constant value as an IR literal expression, for example a `vec4<f32>(…)`
   *  colour, an `array<vec4<f32>, N>(…)` palette, or a struct literal. When present it
   *  replaces `wgslValue` and `cpuValue` on every backend: WGSL and GLSL emit it and the
   *  CPU backend evaluates it. It must be a constant-foldable literal expression (`lit`,
   *  `construct`, `unop` or `binop` over those, or a `constref` to an earlier constant);
   *  it may not read a binding, a parameter, or a runtime input. Ordinary `f32` scalars
   *  keep using the `wgslValue`/`cpuValue` pair. */
  readonly valueExpr?: Expr;
}
