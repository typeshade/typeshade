// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { isFunctionValue } from './registry.js';

function bare(e: ts.Expression): ts.Expression {
  let x = e;
  while (ts.isParenthesizedExpression(x)) x = x.expression;
  return x;
}

function holdsAValue(arg: ts.Expression, sourceFile: ts.SourceFile, scope: LoweringScope): boolean {
  const x = bare(arg);
  if (ts.isArrowFunction(x) || ts.isFunctionExpression(x)) return false;
  if (ts.isIdentifier(x) && scope.resolveCallee(x.text) !== undefined) return false;
  const scratch: TsCompilerDiagnostic[] = [];
  return isFunctionValue(scope.lower.expression(x, sourceFile, scope, scratch)?.type);
}

export function withoutValueArguments(
  functionParams: ReadonlySet<number> | undefined,
  call: ts.CallExpression | ts.NewExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): ReadonlySet<number> {
  const args = call.arguments ?? [];
  return new Set(
    [...(functionParams ?? [])].filter((i) => {
      const arg = args[i];
      return arg === undefined || !holdsAValue(arg, sourceFile, scope);
    }),
  );
}
