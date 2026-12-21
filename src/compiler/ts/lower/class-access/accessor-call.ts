import { userCallExpr } from '../caller-decided.js';
import type { ts } from '../../api/index.js';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { withSpan } from '../../span.js';

export const callOf = (
  decl: FuncDecl,
  args: readonly Expr[],
  sourceFile: ts.SourceFile,
  at: ts.Node,
): Expr => withSpan(userCallExpr(decl, args, at, sourceFile), sourceFile, at);
