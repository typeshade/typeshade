// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { peekingReads } from '../abstract-const.js';
import { dispatchOnTags } from './dispatch.js';
import { isUnion } from './registry.js';
import { writtenNumber } from './written.js';

const inProgress = new WeakSet<ts.Node>();

function namesUserFunction(name: string, scope: LoweringScope): boolean {
  return (
    scope.resolveCallee(name) !== undefined ||
    scope.resolveFileCallee(name) !== undefined ||
    scope.isGenericFunction(name) ||
    scope.isFileGenericFunction(name) ||
    scope.localFunctions()?.has(name) === true
  );
}

function isBuiltinCallee(callee: ts.Expression, scope: LoweringScope): boolean {
  if (ts.isIdentifier(callee)) return !namesUserFunction(callee.text, scope);
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === 'Math'
  );
}

function readsUnionPath(node: ts.Node, sourceFile: ts.SourceFile, scope: LoweringScope): boolean {
  if (ts.isFunctionLike(node)) return false;
  if (
    ts.isIdentifier(node) ||
    ts.isPropertyAccessExpression(node) ||
    ts.isElementAccessExpression(node)
  ) {
    const mark = scope.hoistMark();
    const peeked = peekingReads(() => scope.lower.expression(node, sourceFile, scope, []));
    scope.takeHoisted(mark);
    return isUnion(peeked?.type);
  }
  const children: ts.Node[] = [];
  const operands = ts.isCallExpression(node) ? node.arguments : undefined;
  if (operands !== undefined) children.push(...operands);
  else ts.forEachChild(node, (c) => void children.push(c));
  return children.some((c) => readsUnionPath(c, sourceFile, scope));
}

export function lowerUnionCall(
  node: ts.CallExpression,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lowerPlain: (out: TsCompilerDiagnostic[]) => Expr | undefined,
): Expr | undefined | 'not-a-union-call' {
  if (inProgress.has(node) || node.arguments.length === 0) return 'not-a-union-call';
  if (!isBuiltinCallee(node.expression, scope)) return 'not-a-union-call';
  if (!node.arguments.some((a) => readsUnionPath(a, sourceFile, scope))) return 'not-a-union-call';
  const operands: { node: ts.Expression; value: Expr }[] = [];
  for (const arg of node.arguments) {
    if (writtenNumber(arg) !== undefined || ts.isStringLiteralLike(arg)) continue;
    const value = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (value === undefined) return undefined;
    operands.push({ node: arg, value });
  }
  const lowerWithin = (out: TsCompilerDiagnostic[]): Expr | undefined => {
    inProgress.add(node);
    try {
      return lowerPlain(out);
    } finally {
      inProgress.delete(node);
    }
  };
  if (!operands.some((o) => isUnion(o.value.type))) {
    for (const o of operands) scope.setChainAlias(o.node, () => o.value);
    try {
      return lowerWithin(diagnostics);
    } finally {
      for (const o of operands) scope.setChainAlias(o.node, undefined);
    }
  }
  return dispatchOnTags(
    operands,
    { prepare: (cases) => cases, lower: lowerWithin },
    scope,
    sourceFile,
    diagnostics,
  );
}
