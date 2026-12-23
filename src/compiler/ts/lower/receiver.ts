import { isPropertyAccessExpression } from 'typescript/ast/is';
import type { Expression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { continuesOptionalChain } from './optional-values.js';

export type ReceiverRead = (into: TsCompilerDiagnostic[]) => Expr | undefined;

export const readsItsOwnReceiver = (e: Expression): boolean =>
  isPropertyAccessExpression(e) &&
  (e.questionDotToken !== undefined || continuesOptionalChain(e.expression));

function takeWithin(
  node: Expression,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  before: number,
): TsCompilerDiagnostic[] {
  const start = node.getStart(sourceFile);
  const end = node.getEnd();
  const within = (d: TsCompilerDiagnostic): boolean =>
    d.fileName === sourceFile.fileName && d.start >= start && d.start + d.length <= end;
  const added = diagnostics.splice(before);
  diagnostics.push(...added.filter((d) => !within(d)));
  return added.filter(within);
}

export function receiverOf(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ReceiverRead {
  const receiver = node.expression;
  let lowered:
    | { readonly value: Expr | undefined; readonly said: readonly TsCompilerDiagnostic[] }
    | undefined;
  const lower = (): NonNullable<typeof lowered> => {
    const before = diagnostics.length;
    const value = scope.lower.expression(receiver, sourceFile, scope, diagnostics);
    return { value, said: takeWithin(receiver, sourceFile, diagnostics, before) };
  };
  return (into) => {
    lowered ??= lower();
    into.push(...lowered.said);
    return lowered.value;
  };
}

export function calleeReceiver(
  callee: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ReceiverRead | undefined {
  return isPropertyAccessExpression(callee)
    ? receiverOf(callee, sourceFile, scope, diagnostics)
    : undefined;
}
