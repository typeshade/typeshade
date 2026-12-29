// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import type { Expression, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { callsStaticSuper } from '../lower/class-methods/static-super-call.js';
import { readsAnExpressionName } from '../lower/closures.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { readsItsOwnReceiver, type ReceiverRead } from '../lower/receiver.js';
import { functionValueSignature } from './registry.js';

export function heldCallee(
  callee: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  receiver?: ReceiverRead,
): Expr | undefined {
  if (isParenthesizedExpression(callee))
    return heldCallee(callee.expression, sourceFile, scope, diagnostics);
  if (isIdentifier(callee)) {
    if (readsAnExpressionName(callee)) return undefined;
    const held = scope.resolve(callee.text);
    if (held === undefined || functionValueSignature(held.type) === undefined) return undefined;
    return scope.lower.expression(callee, sourceFile, scope, diagnostics);
  }
  if (
    !isCallExpression(callee) &&
    !isConditionalExpression(callee) &&
    !isElementAccessExpression(callee) &&
    !isPropertyAccessExpression(callee)
  ) {
    return undefined;
  }
  if (isPropertyAccessExpression(callee) && callsStaticSuper(callee, sourceFile, scope)) {
    return undefined;
  }
  const isHeld = (value: Expr | undefined): boolean =>
    functionValueSignature(value?.type) !== undefined;
  const said: TsCompilerDiagnostic[] = [];
  const read = (): Expr | undefined =>
    isPropertyAccessExpression(callee)
      ? lowerPropertyAccess(callee, sourceFile, scope, [], receiver)
      : scope.lower.expression(callee, sourceFile, scope, said);
  const receiverIsShared = receiver !== undefined && !readsItsOwnReceiver(callee);
  const value = receiverIsShared ? read() : scope.keepingIf(read, isHeld);
  if (isHeld(value)) return value;
  if (isConditionalExpression(callee)) diagnostics.push(...said);
  return undefined;
}
