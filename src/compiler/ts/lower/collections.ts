// Implements: Rule 8.22 (docs/language-design.md; traced in reqs/).
// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).

import { logicalTypeKey as typeKey } from '../optional.js';
import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  Node,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isExpressionStatement,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isNonNullExpression,
  isNumericLiteral,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isStringLiteral,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { boolT, u32T, voidT } from '../../../core/ir/types.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { retargetDeclaredIntLit } from '../lit-coerce.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { collectionKeyOf } from '../key-types.js';
import { lowerIntoPlace } from './counter-reading.js';

export const COLLECTION_BUILTINS = [
  'collectionAdd',
  'collectionSet',
  'collectionHas',
  'collectionGet',
  'collectionSize',
] as const;

type Collection = Extract<ShaderType, { kind: 'collection' }>;

const spell = (t: Collection): string =>
  t.value === undefined ? `Set<${t.key}>` : `Map<${t.key}, ${authorTypeText(t.value)}>`;

const MEMBERS = {
  set: ['add', 'has', 'size'],
  map: ['set', 'has', 'get', 'size'],
} as const;

function diag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode = TS_CODES.UNSUPPORTED,
): undefined {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
  return undefined;
}

function membersOf(t: Collection): string {
  return (t.value === undefined ? MEMBERS.set : MEMBERS.map).join(', ');
}

function receiverOf(
  recv: Expr,
  node: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): (Expr & { type: Collection }) | undefined {
  if (recv.type.kind !== 'collection') return undefined;
  if (recv.op !== 'param')
    return diag(
      diagnostics,
      sourceFile,
      node,
      `A ${spell(recv.type)} is read through the kernel function's parameter only. Name the parameter itself.`,
    );
  return recv as Expr & { type: Collection };
}

function keyOf(
  arg: Expression,
  t: Collection,
  what: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const keyT: ShaderType = collectionKeyOf(t) ?? { kind: 'scalar', scalar: t.key };
  return valueOf(arg, keyT, `${what} takes a key of`, sourceFile, scope, diagnostics);
}

function valueOf(
  arg: Expression,
  want: ShaderType,
  saying: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const lowered = lowerIntoPlace(arg, want, sourceFile, scope, diagnostics);
  if (lowered === undefined) return undefined;
  const value = retargetDeclaredIntLit(lowered, arg, want);
  if (typeKey(value.type) !== typeKey(want))
    return diag(
      diagnostics,
      sourceFile,
      arg,
      `${saying} ${authorTypeText(want)}; got a ${authorTypeText(value.type)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
  return value;
}

export function lowerCollectionCall(
  node: CallExpression,
  callee: PropertyAccessExpression,
  recv: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-collection' {
  if (recv.type.kind !== 'collection') return 'not-a-collection';
  const c = receiverOf(recv, node, sourceFile, diagnostics);
  if (c === undefined) return undefined;
  const t = c.type;
  const name = callee.name.text;
  const at = `"${callee.expression.getText(sourceFile)}.${name}"`;
  const args = node.arguments;
  const isMap = t.value !== undefined;
  const known = (isMap ? MEMBERS.map : MEMBERS.set) as readonly string[];
  if (!known.includes(name) || name === 'size')
    return diag(
      diagnostics,
      sourceFile,
      callee.name,
      `A ${spell(t)} in a kernel function has ${membersOf(t)} (change 0080); "${name}" is not one of them.`,
    );
  const arity = name === 'set' ? 2 : 1;
  if (args.length !== arity)
    return diag(
      diagnostics,
      sourceFile,
      node,
      `${at} takes ${arity} argument${arity === 1 ? '' : 's'}; got ${args.length}.`,
      TS_CODES.TYPE_MISMATCH,
    );
  const key = keyOf(args[0]!, t, at, sourceFile, scope, diagnostics);
  if (key === undefined) return undefined;
  if (name === 'add' || name === 'set') {
    if (scope.owner()?.kernel !== true)
      return diag(
        diagnostics,
        sourceFile,
        node,
        `${at} in a local function is not supported yet. Write it in a loop of the kernel function itself, on a line of its own.`,
      );
    if (!scope.inLoop() || !isExpressionStatement(node.parent))
      return diag(
        diagnostics,
        sourceFile,
        node,
        `${at} is a statement in a loop of the kernel function (change 0080). Write it on a line of its own inside a for loop.`,
      );
    if (name === 'add') return { op: 'call', type: voidT, fn: 'collectionAdd', args: [c, key] };
    const value = valueOf(
      args[1]!,
      t.value!,
      `${at} takes a value of`,
      sourceFile,
      scope,
      diagnostics,
    );
    if (value === undefined) return undefined;
    return { op: 'call', type: voidT, fn: 'collectionSet', args: [c, key, value] };
  }
  if (name === 'has') return { op: 'call', type: boolT, fn: 'collectionHas', args: [c, key] };
  if (!guarded(node, sourceFile))
    return diag(
      diagnostics,
      sourceFile,
      node,
      `${at} gives no value for a key the map does not hold, and a shader value has no undefined (change 0080). Read it where "${callee.expression.getText(sourceFile)}.has(${args[0]!.getText(sourceFile)})" is true: inside if (...) or before ? in a conditional.`,
    );
  return { op: 'call', type: t.value!, fn: 'collectionGet', args: [c, key] };
}

export function lowerCollectionSize(
  node: PropertyAccessExpression,
  base: Expr,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined | 'not-a-collection' {
  if (base.type.kind !== 'collection') return 'not-a-collection';
  const c = receiverOf(base, node, sourceFile, diagnostics);
  if (c === undefined) return undefined;
  if (node.name.text !== 'size')
    return diag(
      diagnostics,
      sourceFile,
      node.name,
      `A ${spell(c.type)} in a kernel function has ${membersOf(c.type)} (change 0080); "${node.name.text}" is not one of them.`,
    );
  return { op: 'call', type: u32T, fn: 'collectionSize', args: [c] };
}

function conjuncts(e: Expression): Expression[] {
  while (isParenthesizedExpression(e)) e = e.expression;
  if (isBinaryExpression(e) && e.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken)
    return [...conjuncts(e.left), ...conjuncts(e.right)];
  return [e];
}

function stable(e: Expression): boolean {
  if (isParenthesizedExpression(e)) return stable(e.expression);
  if (isIdentifier(e) || isNumericLiteral(e) || isStringLiteral(e)) return true;
  if (isPropertyAccessExpression(e)) return stable(e.expression);
  if (isElementAccessExpression(e)) return stable(e.expression) && stable(e.argumentExpression);
  if (isPrefixUnaryExpression(e))
    return (
      e.operator !== SyntaxKind.PlusPlusToken &&
      e.operator !== SyntaxKind.MinusMinusToken &&
      stable(e.operand)
    );
  if (isBinaryExpression(e))
    return !isAssignment(e.operatorToken.kind) && stable(e.left) && stable(e.right);
  return false;
}

function isAssignment(k: SyntaxKind): boolean {
  return k >= SyntaxKind.FirstAssignment && k <= SyntaxKind.LastAssignment;
}

function namesIn(e: Node, out = new Set<string>()): Set<string> {
  if (isIdentifier(e)) out.add(e.text);
  e.forEachChild((c) => {
    if (isPropertyAccessExpression(e) && c === e.name) return;
    namesIn(c, out);
  });
  return out;
}

function assignsAny(region: Node, names: ReadonlySet<string>): boolean {
  let found = false;
  const target = (t: Expression): void => {
    let e = t;
    while (
      isParenthesizedExpression(e) ||
      isElementAccessExpression(e) ||
      isPropertyAccessExpression(e) ||
      isNonNullExpression(e)
    )
      e = e.expression;
    if (isIdentifier(e) && names.has(e.text)) found = true;
  };
  const visit = (n: Node): void => {
    if (found) return;
    if (isBinaryExpression(n) && isAssignment(n.operatorToken.kind)) target(n.left);
    if (
      (isPrefixUnaryExpression(n) || isPostfixUnaryExpression(n)) &&
      (n.operator === SyntaxKind.PlusPlusToken || n.operator === SyntaxKind.MinusMinusToken)
    )
      target(n.operand);
    if (isVariableDeclaration(n) && isIdentifier(n.name) && names.has(n.name.text)) found = true;
    n.forEachChild(visit);
  };
  visit(region);
  return found;
}

function holdsHas(cond: Expression, recv: string, key: string, sf: SourceFile): boolean {
  return conjuncts(cond).some((c) => {
    if (!isCallExpression(c) || c.arguments.length !== 1) return false;
    const f = c.expression;
    return (
      isPropertyAccessExpression(f) &&
      f.name.text === 'has' &&
      f.expression.getText(sf) === recv &&
      c.arguments[0]!.getText(sf) === key
    );
  });
}

function guarded(node: CallExpression, sf: SourceFile): boolean {
  const callee = node.expression as PropertyAccessExpression;
  const keyNode = node.arguments[0]!;
  if (!stable(keyNode)) return false;
  const recv = callee.expression.getText(sf);
  const key = keyNode.getText(sf);
  const names = namesIn(keyNode);
  let child: Node = node;
  for (let n = node.parent; n !== undefined; child = n, n = n.parent) {
    if (isFunctionLike(n)) return false;
    const region =
      isIfStatement(n) && child === n.thenStatement && holdsHas(n.expression, recv, key, sf)
        ? n.thenStatement
        : isConditionalExpression(n) && child === n.whenTrue && holdsHas(n.condition, recv, key, sf)
          ? n.whenTrue
          : isBinaryExpression(n) &&
              n.operatorToken.kind === SyntaxKind.AmpersandAmpersandToken &&
              child === n.right &&
              holdsHas(n.left, recv, key, sf)
            ? n.right
            : undefined;
    if (region !== undefined) return !assignsAny(region, names);
  }
  return false;
}
