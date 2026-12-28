// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).

import { writtenSide } from '../function-values/identity/written-side.js';
import type { CallExpression, Expression, Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isElementAccessExpression,
  isFunctionLike,
  isIdentifier,
  isNumericLiteral,
  isPropertyAccessExpression,
  isStringLiteralLikeNode,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { functionValueSignature, type FunctionSignature } from '../function-values/registry.js';
import { readsAnExpressionName } from '../lower/closures.js';
import { peek } from '../lower/peek.js';
import { typeKey } from '../../../core/ir/types.js';
import { withSpan } from '../span.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/push-diag.js';
import { dispatchOnTags, type CaseOperand, type TaggedOperand } from './dispatch.js';
import { converted, isInteger } from './mix.js';
import { isUnion } from './registry.js';
import { writtenNumber } from './written.js';

const inProgress = new WeakSet<Node>();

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

function heldSignature(callee: Expression, scope: LoweringScope): FunctionSignature | undefined {
  if (!isIdentifier(callee) || readsAnExpressionName(callee)) return undefined;
  return functionValueSignature(scope.resolve(callee.text)?.type);
}

function takesWhole({ params, rest }: FunctionSignature, at: number, value: Expr): boolean {
  const param = params[at] ?? rest;
  return param !== undefined && typeKey(param) === typeKey(value.type);
}

function isBuiltinCallee(callee: Expression, scope: LoweringScope): boolean {
  if (isIdentifier(callee)) return !namesUserFunction(callee.text, scope);
  return (
    isPropertyAccessExpression(callee) &&
    isIdentifier(callee.expression) &&
    callee.expression.text === 'Math'
  );
}

const callName = (node: CallExpression): string =>
  isIdentifier(node.expression) ? node.expression.text : '';

const isPath = (node: Node): boolean =>
  isIdentifier(node) ||
  (isPropertyAccessExpression(node) &&
    node.questionDotToken === undefined &&
    isPath(node.expression)) ||
  (isElementAccessExpression(node) &&
    node.questionDotToken === undefined &&
    isPath(node.expression) &&
    (isIdentifier(node.argumentExpression) || isNumericLiteral(node.argumentExpression)));

function readsUnionPath(node: Node, sourceFile: SourceFile, scope: LoweringScope): boolean {
  if (isFunctionLike(node)) return false;
  if (isPath(node)) {
    if (writtenSide(node as Expression, sourceFile, scope) !== undefined) return false;
    const peeked = peek(node as Expression, sourceFile, scope);
    return isUnion(peeked?.type);
  }
  if (isCallExpression(node) && namesPlainFunction(callName(node), scope)) {
    const peeked = peek(node, sourceFile, scope);
    if (isUnion(peeked?.type)) return true;
  }
  const children: Node[] = [];
  if (isCallExpression(node)) children.push(...node.arguments);
  else if (isPropertyAccessExpression(node)) children.push(node.expression);
  else node.forEachChild((c) => void children.push(c));
  return children.some((c) => readsUnionPath(c, sourceFile, scope));
}

export function lowerUnionCall(
  node: CallExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  lowerPlain: (out: TsCompilerDiagnostic[]) => Expr | undefined,
): Expr | undefined | 'not-a-union-call' {
  if (inProgress.has(node) || node.arguments.length === 0) return 'not-a-union-call';
  if (!isBuiltinCallee(node.expression, scope)) return 'not-a-union-call';
  if (!node.arguments.some((a) => readsUnionPath(a, sourceFile, scope))) return 'not-a-union-call';
  const held = heldSignature(node.expression, scope);
  const operands: TaggedOperand[] = [];
  for (const [at, arg] of node.arguments.entries()) {
    if (writtenNumber(arg) !== undefined || isStringLiteralLikeNode(arg)) continue;
    const value = scope.lower.expression(arg, sourceFile, scope, diagnostics);
    if (value === undefined) return undefined;
    const isWhole = held !== undefined && takesWhole(held, at, value);
    operands.push({ node: arg, value, isWhole });
  }
  const lowerWithin = (out: TsCompilerDiagnostic[]): Expr | undefined => {
    inProgress.add(node);
    try {
      const call = lowerPlain(out);
      return call?.op === 'call' ? withSpan(call, sourceFile, node) : call;
    } finally {
      inProgress.delete(node);
    }
  };
  if (!operands.some((o) => !o.isWhole && isUnion(o.value.type))) {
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
    { prepare: mixNumbers, lower: lowerWithin, runsOperandsFirst: held !== undefined },
    scope,
    sourceFile,
    diagnostics,
  );
}
