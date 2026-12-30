// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { callsStaticSuper } from '../lower/class-methods/static-super-call.js';
import { readsAnExpressionName } from '../lower/closures.js';
import { lowerPropertyAccess } from '../lower/expression-prop.js';
import { refuseNonNull } from '../lower/optional-values.js';
import { pushDiag } from '../lower/optional-values/diagnostic.js';
import { absentCallSentence } from '../lower/optional-values/sentences.js';
import { readsItsOwnReceiver, type ReceiverRead } from '../lower/receiver.js';
import { optionalInner } from '../optional.js';
import { functionValueSignature } from './registry.js';

const optionalFunction = (type: ShaderType | undefined): boolean =>
  functionValueSignature(optionalInner(type)) !== undefined;

const isNullishChoice = (callee: Expression): boolean =>
  isBinaryExpression(callee) && callee.operatorToken.kind === SyntaxKind.QuestionQuestionToken;

function asWritten(callee: Expression): Expression {
  let at = callee;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  return at;
}

function calledOptional(
  callee: Identifier,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const said: TsCompilerDiagnostic[] = [];
  const value = scope.lower.expression(callee, sourceFile, scope, said);
  if (value !== undefined || said.some((d) => d.code !== TS_CODES.TYPE_MISMATCH)) {
    diagnostics.push(...said);
    return value;
  }
  const { type } = scope.resolve(callee.text)!;
  pushDiag(
    diagnostics,
    sourceFile,
    asWritten(callee),
    absentCallSentence(callee, type, sourceFile),
  );
  return undefined;
}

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
    if (held === undefined) return undefined;
    if (optionalFunction(held.type)) return calledOptional(callee, sourceFile, scope, diagnostics);
    if (functionValueSignature(held.type) === undefined) return undefined;
    return scope.lower.expression(callee, sourceFile, scope, diagnostics);
  }
  if (isNonNullExpression(callee)) {
    if (refuseNonNull(callee, scope, sourceFile, diagnostics)) return undefined;
    return heldCallee(callee.expression, sourceFile, scope, diagnostics);
  }
  if (
    !isCallExpression(callee) &&
    !isNullishChoice(callee) &&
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
      ? lowerPropertyAccess(callee, sourceFile, scope, said, receiver)
      : scope.lower.expression(callee, sourceFile, scope, said);
  const receiverIsShared = receiver !== undefined && !readsItsOwnReceiver(callee);
  const value = receiverIsShared ? read() : scope.keepingIf(read, isHeld);
  if (isHeld(value)) {
    diagnostics.push(...said);
    return value;
  }
  if (optionalFunction(value?.type)) {
    pushDiag(
      diagnostics,
      sourceFile,
      asWritten(callee),
      absentCallSentence(callee, value!.type, sourceFile),
    );
    return undefined;
  }
  if (isConditionalExpression(callee)) diagnostics.push(...said);
  return undefined;
}
