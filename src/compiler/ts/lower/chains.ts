import { peek } from './peek.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  Node,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isCallExpression,
  isElementAccessExpression,
  isIdentifier,
  isNewExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr, Stmt } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { LoweringScope } from '../context.js';
import { lowerCall } from './expression-call.js';
import { lowerMutatingCall } from './class-methods/mutating.js';
import { memberFunctionOf } from './class-access/checks.js';
import { isReplacedByRunning } from '../object-share/replaced-by-index.js';

const unparen = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? unparen(e.expression) : e;

function receiverOf(e: Expression): Expression | undefined {
  const x = unparen(e);
  if (isCallExpression(x) && isPropertyAccessExpression(x.expression)) {
    return x.expression.expression;
  }
  if (isPropertyAccessExpression(x)) return x.expression;
  return undefined;
}

function isMemberCall(e: Expression): e is CallExpression {
  const x = unparen(e);
  return (
    isCallExpression(x) &&
    isPropertyAccessExpression(x.expression) &&
    x.expression.expression.kind !== SyntaxKind.SuperKeyword
  );
}

function isPlace(e: Expression): boolean {
  const x = unparen(e);
  if (isIdentifier(x) || x.kind === SyntaxKind.ThisKeyword) return true;
  if (isPropertyAccessExpression(x)) return isPlace(x.expression);
  if (isElementAccessExpression(x)) return isPlace(x.expression) && !hasCall(x.argumentExpression);
  return false;
}

function hasCall(e: Node): boolean {
  if (isCallExpression(e) || isNewExpression(e)) return true;
  return e.forEachChild(hasCall) ?? false;
}

function indexesOf(e: Expression): Expression[] {
  const x = unparen(e);
  if (isPropertyAccessExpression(x)) return indexesOf(x.expression);
  if (isElementAccessExpression(x)) {
    const index = unparen(x.argumentExpression);
    return [...indexesOf(x.expression), ...(isNumericLiteral(index) ? [] : [index])];
  }
  return [];
}

function lowerCallStatement(
  call: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const mutating = lowerMutatingCall(call, sourceFile, scope, diagnostics);
  if (mutating !== 'not-a-mutating-call') return mutating;
  const lowered = lowerCall(call, sourceFile, scope, diagnostics);
  if (lowered === undefined || lowered.op !== 'call') return undefined;
  return { s: 'call', expr: lowered };
}

export function lowerChainPrelude(
  expr: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt[] | undefined | 'not-a-chain' {
  let calls: CallExpression[] = [];
  let root = receiverOf(expr);
  if (root === undefined) return 'not-a-chain';
  while (isMemberCall(root)) {
    calls.unshift(unparen(root) as CallExpression);
    root = receiverOf(root)!;
  }
  root = unparen(root);
  const isNew = isNewExpression(root);
  if (calls.length === 0 && !isNew) return 'not-a-chain';
  if (!isNew && !isPlace(root)) return 'not-a-chain';
  const seen = peek(root, sourceFile, scope);
  if (seen === undefined || seen.type.kind !== 'struct') return 'not-a-chain';
  const struct = seen.type.name;
  for (const call of calls) {
    const name = (call.expression as PropertyAccessExpression).name.text;
    const found = memberFunctionOf(struct, name, 'method', scope);
    if (found?.cf.returnsThis !== true || found.cf.kind !== 'method') return 'not-a-chain';
  }
  if (calls.length === 0) {
    if (!isNew || !isMemberCall(expr)) return 'not-a-chain';
    const name = ((unparen(expr) as CallExpression).expression as PropertyAccessExpression).name
      .text;
    if (memberFunctionOf(struct, name, 'method', scope)?.cf.mutates !== true) return 'not-a-chain';
  }
  if (!isNew) {
    const place = root;
    const replacing = calls.findIndex((c) => isReplacedByRunning([c], place, sourceFile));
    if (replacing === 0) return 'not-a-chain';
    if (replacing > 0) calls = calls.slice(0, replacing);
  }
  const prelude: Stmt[] = [];
  let make: () => Expr;
  if (isNew) {
    const built = scope.lower.expression(root, sourceFile, scope, diagnostics);
    if (built === undefined) return undefined;
    const name = scope.defineTemp('_chain', built.type, true);
    prelude.push({ s: 'var', name, type: built.type, init: built });
    make = (): Expr => ({ op: 'varref', type: built.type, name });
    scope.setChainAlias(root, make);
  } else {
    for (const index of indexesOf(root)) {
      const value = scope.lower.expression(index, sourceFile, scope, diagnostics);
      if (value === undefined) return undefined;
      const name = scope.defineTemp('_at', value.type);
      prelude.push({ s: 'let', name, expr: value });
      const type = value.type;
      scope.setChainAlias(index, (): Expr => ({ op: 'varref', type, name }));
    }
    const at = root;
    make = (): Expr => scope.lower.expression(at, sourceFile, scope, [])!;
  }
  for (const call of calls) {
    const stmt = lowerCallStatement(call, sourceFile, scope, diagnostics);
    if (stmt === undefined) return undefined;
    prelude.push(stmt);
    scope.setChainAlias(call, make);
  }
  return prelude;
}
