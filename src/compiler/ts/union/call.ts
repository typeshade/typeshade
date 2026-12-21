// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { ts } from '../api/index.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { peekingReads } from '../abstract-const.js';
import { typeKey } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { dispatchOnTags, type CaseOperand } from './dispatch.js';
import { converted, isInteger } from './mix.js';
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

function namesPlainFunction(name: string, scope: LoweringScope): boolean {
  return (
    (scope.resolveCallee(name) !== undefined || scope.resolveFileCallee(name) !== undefined) &&
    !scope.isGenericFunction(name) &&
    !scope.isFileGenericFunction(name)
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

const callName = (node: ts.CallExpression): string =>
  ts.isIdentifier(node.expression) ? node.expression.text : '';

const isPath = (node: ts.Node): boolean =>
  ts.isIdentifier(node) ||
  (ts.isPropertyAccessExpression(node) &&
    node.questionDotToken === undefined &&
    isPath(node.expression)) ||
  (ts.isElementAccessExpression(node) &&
    node.questionDotToken === undefined &&
    isPath(node.expression) &&
    (ts.isIdentifier(node.argumentExpression) || ts.isNumericLiteral(node.argumentExpression)));

function readsUnionPath(node: ts.Node, sourceFile: ts.SourceFile, scope: LoweringScope): boolean {
  if (ts.isFunctionLike(node)) return false;
  if (isPath(node)) {
    const mark = scope.hoistMark();
    const peeked = peekingReads(() =>
      scope.lower.expression(node as ts.Expression, sourceFile, scope, []),
    );
    scope.takeHoisted(mark);
    return isUnion(peeked?.type);
  }
  if (ts.isCallExpression(node) && namesPlainFunction(callName(node), scope)) {
    const mark = scope.hoistMark();
    const peeked = peekingReads(() => scope.lower.expression(node, sourceFile, scope, []));
    scope.takeHoisted(mark);
    if (isUnion(peeked?.type)) return true;
  }
  const children: ts.Node[] = [];
  if (ts.isCallExpression(node)) children.push(...node.arguments);
  else if (ts.isPropertyAccessExpression(node)) children.push(node.expression);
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
  const mixNumbers = (
    cases: readonly CaseOperand[],
    out: TsCompilerDiagnostic[],
  ): readonly CaseOperand[] | undefined => {
    if (cases.length < 2) return cases;
    const keys = cases.map((c) => typeKey(c.value.type));
    if (keys.includes('i32') && keys.includes('u32')) {
      const text = node.getText(sourceFile).replace(/\s+/g, ' ');
      pushDiag(
        out,
        sourceFile,
        node,
        `Cannot mix an i32 and a u32 in "${text}": it meets an i32 case with a u32 case, ` +
          `and neither type holds the other's range. Convert one side with i32(n) or u32(n).`,
        TS_CODES.TYPE_MISMATCH,
      );
      return undefined;
    }
    if (!keys.includes('f32')) return cases;
    return cases.map((c) => (isInteger(typeKey(c.value.type)) ? converted(c) : c));
  };
  return dispatchOnTags(
    node,
    operands,
    { prepare: mixNumbers, lower: lowerWithin },
    scope,
    sourceFile,
    diagnostics,
  );
}
