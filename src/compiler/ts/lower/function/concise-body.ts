import { SyntaxKind } from 'typescript/ast';
import type { ArrowFunction, Expression, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import type { FuncDecl, Stmt } from '../../../../core/ir/nodes.js';
import { voidT, type ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { asOneUnit } from '../../sequence/moved.js';
import { withSpan } from '../../span.js';
import { stageCallOfFunction } from '../../stage-call.js';
import { isFieldFunction } from '../../structs/field-function.js';
import {
  lowerExpressionAsStatement,
  lowerVoidArrowBody,
} from '../statement/expression-statement.js';
import { givesNothing, runForEffect } from '../statement/effect-only.js';
import { inferredArrowValue, lowerArrowValue } from './arrow-values.js';
import { isIntegerWrittenRead } from '../../abstract-const.js';
import { isIntegerWrittenValue } from '../../integer-literal-tree.js';
import { noteCallerDecided, readsUndecided } from '../../use-inference.js';

function runsAsStatement(body: Expression): boolean {
  let e = body;
  while (isParenthesizedExpression(e)) e = e.expression;
  if (isPostfixUnaryExpression(e)) return true;
  if (isPrefixUnaryExpression(e)) {
    return e.operator === SyntaxKind.PlusPlusToken || e.operator === SyntaxKind.MinusMinusToken;
  }
  return (
    isBinaryExpression(e) &&
    e.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    e.operatorToken.kind <= SyntaxKind.LastAssignment
  );
}

function lowerAsOneStatement(
  fn: ArrowFunction,
  body: Expression,
  stub: FuncDecl,
  infers: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const voidResult = fn.type === undefined || fn.type.kind === SyntaxKind.VoidKeyword;
  if (isFieldFunction(fn) && voidResult && runsAsStatement(body)) {
    if (infers) (stub as { ret: ShaderType }).ret = voidT;
    const lowered = lowerExpressionAsStatement(body, body, sourceFile, scope, diagnostics);
    if (lowered === undefined) return [];
    return (Array.isArray(lowered) ? lowered : [lowered]).map((s) => withSpan(s, sourceFile, body));
  }
  if (!infers && typeKey(stub.ret) !== 'void') {
    return lowerArrowValue(body, stub, sourceFile, scope, diagnostics);
  }
  const value = scope.lower.expression(body, sourceFile, scope, diagnostics);
  if (value === undefined) return [];
  if (infers) {
    (stub as { ret: ShaderType }).ret = value.type;
    if (isIntegerWrittenValue(body) || isIntegerWrittenRead(body) || readsUndecided(value))
      noteCallerDecided(sourceFile, fn);
  }
  if (givesNothing(value.type)) {
    (stub as { ret: ShaderType }).ret = voidT;
    const run = runForEffect(value, scope).map((s) => withSpan(s, sourceFile, body));
    return [...run, { s: 'return' }];
  }
  return [withSpan({ s: 'return', expr: value }, sourceFile, body)];
}

function lowerBodyExpression(
  fn: ArrowFunction,
  stub: FuncDecl,
  infers: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const body = fn.body as Expression;
  if (isFieldFunction(fn) || stageCallOfFunction(fn) !== undefined) {
    return lowerAsOneStatement(fn, body, stub, infers, sourceFile, scope, diagnostics);
  }
  if (infers) return inferredArrowValue(body, stub, sourceFile, scope, diagnostics);
  return typeKey(stub.ret) === 'void'
    ? lowerVoidArrowBody(body, sourceFile, scope, diagnostics)
    : lowerArrowValue(body, stub, sourceFile, scope, diagnostics);
}

export function lowerConciseBody(
  fn: ArrowFunction,
  stub: FuncDecl,
  infers: boolean,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] {
  const mark = scope.hoistMark();
  const list = scope.withHoisting(true, () =>
    lowerBodyExpression(fn, stub, infers, sourceFile, scope, diagnostics),
  );
  const held = scope.takeHoisted(mark);
  const ordered = asOneUnit(held, list);
  if (held.length > 0) for (const s of ordered) withSpan(s, sourceFile, fn.body);
  return ordered;
}
