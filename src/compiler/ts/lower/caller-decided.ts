// Implements: Rule 8.19 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { markCarriedRead } from '../abstract-const.js';
import { recordCopyCall } from '../symbols.js';
import { callerDecidedCall, markInferredRead } from '../use-inference.js';
import { carriedOf } from '../inferred-origin.js';

export function userCallExpr(
  decl: FuncDecl,
  args: readonly Expr[],
  node: ts.Node,
  sourceFile: ts.SourceFile,
): Expr {
  const site = callerDecidedCall(decl, node, sourceFile);
  const target = site?.target ?? decl;
  if (site !== undefined) {
    const named = calleeNameOf(node);
    if (named !== undefined)
      recordCopyCall(
        sourceFile,
        named,
        target.ret,
        target.params.map((p) => p.type),
      );
  }
  return markInferredRead(
    markCarriedRead(
      { op: 'call', type: target.ret, fn: target.name, args: [...args], declRef: target },
      node,
      carriedOf(undefined, site?.value),
    ),
    node,
    site?.value,
  );
}

function calleeNameOf(node: ts.Node): ts.Node | undefined {
  const callee = ts.isCallExpression(node) ? node.expression : node;
  if (ts.isPropertyAccessExpression(callee)) return callee.name;
  if (ts.isIdentifier(callee)) return callee;
  return undefined;
}
