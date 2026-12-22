import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';

export type Receiver = (into: TsCompilerDiagnostic[]) => Expr | undefined;

export function receiverOf(
  node: ts.PropertyAccessExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  reported: readonly TsCompilerDiagnostic[],
): Receiver {
  let lowered:
    | { readonly value: Expr | undefined; readonly added: readonly TsCompilerDiagnostic[] }
    | undefined;
  const lower = (): NonNullable<typeof lowered> => {
    const all = [...reported];
    const value = scope.lower.expression(node.expression, sourceFile, scope, all);
    return { value, added: all.slice(reported.length) };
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
  reported: readonly TsCompilerDiagnostic[],
): Receiver | undefined {
  return ts.isPropertyAccessExpression(callee)
    ? receiverOf(callee, sourceFile, scope, reported)
    : undefined;
}
