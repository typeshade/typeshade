// Implements: Rule 8.19 (docs/language-design.md; traced in reqs/).

import type { Node, SourceFile } from 'typescript/ast';
import { isCallExpression, isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { markCarriedRead } from '../abstract-const.js';
import { recordCopyCall } from '../symbols.js';
import { callerDecidedCall, markInferredRead } from '../use-inference.js';
import { carriedOf } from '../inferred-origin.js';
import { hostCallExpr } from '../host-functions/call.js';
import { isHostStub } from '../host-functions/registry.js';

export function userCallExpr(
  decl: FuncDecl,
  args: readonly Expr[],
  node: Node,
  sourceFile: SourceFile,
): Expr {
  if (isHostStub(decl)) return hostCallExpr(decl, args);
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

function calleeNameOf(node: Node): Node | undefined {
  const callee = isCallExpression(node) ? node.expression : node;
  if (isPropertyAccessExpression(callee)) return callee.name;
  if (isIdentifier(callee)) return callee;
  return undefined;
}
