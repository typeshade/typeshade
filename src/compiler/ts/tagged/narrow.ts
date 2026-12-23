import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, SourceFile, TypeNode } from 'typescript/ast';
import {
  isBinaryExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { lowerIdentifier } from '../lower/expression/identifier.js';
import { TS_CODES } from '../codes.js';
import { pushDiag } from '../lower/class-methods/push-diag.js';
import { lowerFromTagged } from './convert.js';
import { familyOf, hierarchyOf } from './hierarchy.js';
import { stepToUntagged } from './lost-classes.js';
import { memberFunctionOf } from '../lower/class-access/checks.js';
import { isTaggedBase } from './state.js';

const strip = (e: Expression): Expression =>
  isParenthesizedExpression(e) ? strip(e.expression) : e;

function testedClass(test: Expression, name: string): string | undefined {
  const e = strip(test);
  if (!isBinaryExpression(e)) return undefined;
  const op = e.operatorToken.kind;
  if (op === SyntaxKind.AmpersandAmpersandToken)
    return testedClass(e.left, name) ?? testedClass(e.right, name);
  const left = strip(e.left);
  if (
    op === SyntaxKind.InstanceOfKeyword &&
    isIdentifier(left) &&
    left.text === name &&
    isIdentifier(e.right)
  )
    return e.right.text;
  return undefined;
}

function isWriteRoot(node: Expression): boolean {
  let at: Node = node;
  while (
    (isPropertyAccessExpression(at.parent) || isElementAccessExpression(at.parent)) &&
    at.parent.expression === at
  )
    at = at.parent;
  const parent = at.parent;
  if (isBinaryExpression(parent) && parent.left === at)
    return (
      parent.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      parent.operatorToken.kind <= SyntaxKind.LastAssignment
    );
  return (
    (isPrefixUnaryExpression(parent) || isPostfixUnaryExpression(parent)) &&
    (parent.operator === SyntaxKind.PlusPlusToken || parent.operator === SyntaxKind.MinusMinusToken)
  );
}

export function narrowedTo(node: Identifier): string | undefined {
  let child: Node = node;
  for (let at: Node | undefined = node.parent; at !== undefined; child = at, at = at.parent) {
    if (isFunctionLike(at)) return undefined;
    if (isIfStatement(at) && child === at.thenStatement) {
      const hit = testedClass(at.expression, node.text);
      if (hit !== undefined) return hit;
    }
    if (isConditionalExpression(at) && child === at.whenTrue) {
      const hit = testedClass(at.condition, node.text);
      if (hit !== undefined) return hit;
    }
    if (
      isBinaryExpression(at) &&
      at.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken &&
      child === at.right
    ) {
      const hit = testedClass(at.left, node.text);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

export function narrowIdentifier(
  node: Identifier,
  value: Expr | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  if (value?.type.kind !== 'struct' || !isTaggedBase(sourceFile, value.type.name)) return value;
  const base = value.type.name;
  const cls = narrowedTo(node);
  if (cls === undefined || cls === base || isWriteRoot(node)) return value;
  if (!familyOf(base, scope.classOrigins()).includes(cls)) return value;
  if (dispatchedThroughBase(node, base, cls, scope)) return value;
  stepToUntagged(
    { from: base, to: cls, down: true, fresh: false, node, use: node },
    sourceFile,
    scope,
  );
  return lowerFromTagged(value, base, cls, scope) ?? value;
}

export function isUnprovedDowncast(
  value: Expr,
  claimedName: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  return (
    value.type.kind === 'struct' &&
    isTaggedBase(sourceFile, value.type.name) &&
    scope.extendsStruct(claimedName, value.type.name)
  );
}

export function narrowedIdentifier(
  node: Identifier,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const value = lowerIdentifier(node, sourceFile, scope, diagnostics, contextual);
  if (contextual?.kind === 'struct' && value?.type.kind === 'struct')
    if (contextual.name === value.type.name) return value;
  return narrowIdentifier(node, value, sourceFile, scope);
}

export function pushClaimMismatch(
  node: Expression,
  typeNode: TypeNode,
  keyword: 'as' | 'satisfies',
  lowered: Expr,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const typeText = typeNode.getText(sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${keyword}" states a type, it does not convert: "${node.getText(sourceFile)}" is ` +
      `${authorTypeText(lowered.type)}, not ${typeText}. Write ${typeText}(...) to convert, ` +
      `or drop the "${keyword}".`,
    TS_CODES.TYPE_MISMATCH,
  );
}

function dispatchedThroughBase(
  node: Identifier,
  base: string,
  cls: string,
  scope: LoweringScope,
): boolean {
  const access = node.parent;
  if (!isPropertyAccessExpression(access) || access.expression !== node) return false;
  const member = access.name.text;
  if (scope.fieldType(cls, member) !== undefined) return false;
  const inBase =
    memberFunctionOf(base, member, 'method', scope) !== undefined ||
    memberFunctionOf(base, member, 'get', scope) !== undefined;
  const names = hierarchyOf(base, scope.classOrigins());
  const leaf = !names.some((n) => n !== cls && scope.extendsStruct(n, cls));
  return inBase || !leaf;
}
