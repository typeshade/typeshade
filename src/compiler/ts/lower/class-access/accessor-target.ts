import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';

export interface AccessorTarget {
  readonly type: ShaderType;
  readonly read: Expr | undefined;
  readonly write: (value: Expr) => Stmt;
}
