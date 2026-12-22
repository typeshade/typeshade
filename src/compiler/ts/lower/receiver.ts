import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export type ReceiverRead = (into: TsCompilerDiagnostic[]) => Expr | undefined;

export function receiverOf(
  node: ts.PropertyAccessExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ReceiverRead {
  let lowered:
    | { readonly value: Expr | undefined; readonly added: readonly TsCompilerDiagnostic[] }
    | undefined;
  const lower = (): NonNullable<typeof lowered> => {
    const before = diagnostics.length;
    const value = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
    return { value, added: diagnostics.splice(before) };
  };
  return (into) => {
    lowered ??= lower();
    into.push(...lowered.added);
    return lowered.value;
  };
}

export function calleeReceiver(
  callee: ts.Expression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): ReceiverRead | undefined {
  return ts.isPropertyAccessExpression(callee)
    ? receiverOf(callee, sourceFile, scope, diagnostics)
    : undefined;
}
