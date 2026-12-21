import { userCallExpr } from '../caller-decided.js';
import type { Node, SourceFile } from 'typescript/ast';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { withSpan } from '../../span.js';

export const callOf = (
  decl: FuncDecl,
  args: readonly Expr[],
  sourceFile: SourceFile,
  at: Node,
): Expr => withSpan(userCallExpr(decl, args, at, sourceFile), sourceFile, at);
