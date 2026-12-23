import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
} from 'typescript/ast/is';
import { constNumber } from './tree-operand.js';
import { containsTree } from './tree-sources.js';
import { untypedConstant } from './typed-node.js';
import { skipParenNodes, wrapList } from './written-syntax.js';

export const ALL_SCALARS: readonly ('i32' | 'u32' | 'f32')[] = ['i32', 'u32', 'f32'];

export const NO_WRAP_REMEDY = "Declare the type of the division's operands to choose it.";

export function wrapsCannotChoose(
  at: Expression,
  allowed: readonly string[],
  constant = false,
): boolean {
  const offers = (t: string) => allowed.some((a) => a === t || (t === 'f32' && a === 'f32(i32'));
  if (allowed.length === 0) return true;
  let node: Expression = at;
  let negated = false;
  while (
    isParenthesizedExpression(node) ||
    (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.MinusToken)
  ) {
    if (isPrefixUnaryExpression(node)) {
      negated = true;
      node = node.operand;
    } else node = node.expression;
  }
  if (!isBinaryExpression(node)) return false;
  if (negated && offers('u32')) return true;
  const outward = (n: Node): Node => {
    let u = n;
    while (isParenthesizedExpression(u.parent)) u = u.parent;
    return u;
  };
  let use = outward(at);
  let p = use.parent;
  if (isPrefixUnaryExpression(p) && p.operator === SyntaxKind.MinusToken) {
    if (offers('u32')) return true;
    use = outward(p);
    p = use.parent;
  }
  const bits = [
    SyntaxKind.BarToken,
    SyntaxKind.AmpersandToken,
    SyntaxKind.CaretToken,
    SyntaxKind.LessThanLessThanToken,
    SyntaxKind.GreaterThanGreaterThanToken,
    SyntaxKind.BarEqualsToken,
    SyntaxKind.AmpersandEqualsToken,
    SyntaxKind.CaretEqualsToken,
  ];
  if (
    offers('f32') &&
    ((isBinaryExpression(p) && bits.includes(p.operatorToken.kind)) ||
      (isPrefixUnaryExpression(p) && p.operator === SyntaxKind.TildeToken))
  ) {
    return true;
  }
  if (
    (offers('i32') || offers('u32')) &&
    isBinaryExpression(p) &&
    p.right === use &&
    [
      SyntaxKind.SlashToken,
      SyntaxKind.PercentToken,
      SyntaxKind.SlashEqualsToken,
      SyntaxKind.PercentEqualsToken,
    ].includes(p.operatorToken.kind)
  ) {
    const a = constNumber(node.left);
    const b = constNumber(node.right);
    if (a !== undefined && b !== undefined && b !== 0 && Math.trunc(a / b) === 0) return true;
  }
  if (!constant) return false;
  const divisor = skipParenNodes(node.right);
  const readsConstant = (x: Node): boolean =>
    (isIdentifier(x) && untypedConstant(x) !== undefined) ||
    x.forEachChild((c) => (readsConstant(c) ? true : undefined)) === true;
  return !isIdentifier(divisor) && containsTree(divisor) && readsConstant(divisor);
}

export function genericDivisionRemedy(
  subjects: readonly string[],
  allowed: readonly string[] = ALL_SCALARS,
  division?: { readonly node: Expression; readonly constant?: boolean },
): string {
  if (division !== undefined && wrapsCannotChoose(division.node, allowed, division.constant)) {
    return NO_WRAP_REMEDY;
  }
  const forms = allowed.map((t) => (t === 'f32(i32' ? 'f32(i32(…))' : `${t}(…)`));
  const list =
    forms.length <= 1 ? (forms[0] ?? '') : `${forms.slice(0, -1).join(', ')} or ${forms.at(-1)!}`;
  return `Write ${list} around ${wrapList(subjects)} to choose the division.`;
}
