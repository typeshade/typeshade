import ts from 'typescript';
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

const strip = (e: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(e) ? strip(e.expression) : e;

function testedClass(test: ts.Expression, name: string): string | undefined {
  const e = strip(test);
  if (!ts.isBinaryExpression(e)) return undefined;
  const op = e.operatorToken.kind;
  if (op === ts.SyntaxKind.AmpersandAmpersandToken)
    return testedClass(e.left, name) ?? testedClass(e.right, name);
  const left = strip(e.left);
  if (
    op === ts.SyntaxKind.InstanceOfKeyword &&
    ts.isIdentifier(left) &&
    left.text === name &&
    ts.isIdentifier(e.right)
  )
    return e.right.text;
  return undefined;
}

function isWriteRoot(node: ts.Expression): boolean {
  let at: ts.Node = node;
  while (
    (ts.isPropertyAccessExpression(at.parent) || ts.isElementAccessExpression(at.parent)) &&
    at.parent.expression === at
  )
    at = at.parent;
  const parent = at.parent;
  if (ts.isBinaryExpression(parent) && parent.left === at)
    return (
      parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    );
  return (
    (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
    (parent.operator === ts.SyntaxKind.PlusPlusToken ||
      parent.operator === ts.SyntaxKind.MinusMinusToken)
  );
}

export function narrowedTo(node: ts.Identifier): string | undefined {
  let child: ts.Node = node;
  for (let at: ts.Node | undefined = node.parent; at !== undefined; child = at, at = at.parent) {
    if (ts.isFunctionLike(at)) return undefined;
    if (ts.isIfStatement(at) && child === at.thenStatement) {
      const hit = testedClass(at.expression, node.text);
      if (hit !== undefined) return hit;
    }
    if (ts.isConditionalExpression(at) && child === at.whenTrue) {
      const hit = testedClass(at.condition, node.text);
      if (hit !== undefined) return hit;
    }
    if (
      ts.isBinaryExpression(at) &&
      at.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      child === at.right
    ) {
      const hit = testedClass(at.left, node.text);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

export function readsField(node: ts.Expression, cls: string, scope: LoweringScope): boolean {
  let at: ts.Node = node;
  while (!ts.isPropertyAccessExpression(at.parent)) {
    if (!ts.isParenthesizedExpression(at.parent) && !ts.isAssertionExpression(at.parent))
      return false;
    at = at.parent;
  }
  return at.parent.expression === at && scope.fieldType(cls, at.parent.name.text) !== undefined;
}

export function narrowIdentifier(
  node: ts.Identifier,
  value: Expr | undefined,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  if (value?.type.kind !== 'struct' || !isTaggedBase(sourceFile, value.type.name)) return value;
  const base = value.type.name;
  const cls = narrowedTo(node);
  if (cls === undefined || cls === base || isWriteRoot(node)) return value;
  if (!familyOf(base, scope.classOrigins()).includes(cls)) return value;
  if (dispatchedThroughBase(node, base, cls, scope)) return value;
  if (!readsField(node, cls, scope)) stepToUntagged(undefined, cls, node, sourceFile, scope);
  return lowerFromTagged(value, base, cls, scope) ?? value;
}

export function isUnprovedDowncast(
  value: Expr,
  claimedName: string,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): boolean {
  return (
    value.type.kind === 'struct' &&
    isTaggedBase(sourceFile, value.type.name) &&
    scope.extendsStruct(claimedName, value.type.name)
  );
}

export function narrowedIdentifier(
  node: ts.Identifier,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  contextual?: ShaderType,
): Expr | undefined {
  const value = lowerIdentifier(node, sourceFile, scope, diagnostics, contextual);
  return narrowIdentifier(node, value, sourceFile, scope);
}

export function pushClaimMismatch(
  node: ts.Expression,
  typeNode: ts.TypeNode,
  keyword: 'as' | 'satisfies',
  lowered: Expr,
  sourceFile: ts.SourceFile,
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
  node: ts.Identifier,
  base: string,
  cls: string,
  scope: LoweringScope,
): boolean {
  const access = node.parent;
  if (!ts.isPropertyAccessExpression(access) || access.expression !== node) return false;
  const member = access.name.text;
  if (scope.fieldType(cls, member) !== undefined) return false;
  const inBase =
    memberFunctionOf(base, member, 'method', scope) !== undefined ||
    memberFunctionOf(base, member, 'get', scope) !== undefined;
  const names = hierarchyOf(base, scope.classOrigins());
  const leaf = !names.some((n) => n !== cls && scope.extendsStruct(n, cls));
  return inBase || !leaf;
}
