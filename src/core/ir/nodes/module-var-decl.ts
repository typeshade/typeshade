import type { Expr } from '../nodes.js';
import type { ShaderType } from '../types.js';

/** One entry of {@link ModuleDecl.vars}: a module-scope variable that is not a resource
 *  (roadmap 0.2 item 5, #82). `workgroup` is WGSL's `var<workgroup>`, memory one workgroup's
 *  invocations share, zero at the start of each workgroup and never initialised. `private` is
 *  WGSL's `var<private>`, a value each invocation owns for its lifetime, `init` or zero at its
 *  start. Neither has a group, a binding or a byte layout, so {@link reflect} reports nothing
 *  for one; a host never binds it.
 *
 *  Exported from `typeshade`, `typeshade/core/ir`.
 */
export interface ModuleVarDecl {
  readonly name: string;
  readonly space: 'workgroup' | 'private';
  readonly type: ShaderType;
  /** The initial value, a constant expression over literals and module consts. Only a
   *  `private` variable carries one; WGSL forbids an initializer on `workgroup` memory. */
  readonly init?: Expr | undefined;
}
