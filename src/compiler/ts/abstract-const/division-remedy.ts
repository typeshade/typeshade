import ts from 'typescript';
import { containsTree } from './tree-sources.js';
import { untypedConstant } from './typed-node.js';
import { constantValue, skipParenNodes, wrapList } from './written-syntax.js';

export const ALL_SCALARS: readonly ('i32' | 'u32' | 'f32')[] = ['i32', 'u32', 'f32'];

export const NO_WRAP_REMEDY = "Declare the type of the division's operands to choose it.";

const constNumber = (node: ts.Expression): number | undefined =>
  constantValue(node, (id) => untypedConstant(id)?.initializer);

export function wrapsCannotChoose(
  at: ts.Expression,
  allowed: readonly string[],
  constant = false,
): boolean {
  const offers = (t: string) => allowed.some((a) => a === t || (t === 'f32' && a === 'f32(i32'));
  if (allowed.length === 0) return true;
  let node: ts.Expression = at;
  let negated = false;
  while (
    ts.isParenthesizedExpression(node) ||
    (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken)
  ) {
    if (ts.isPrefixUnaryExpression(node)) {
      negated = true;
      node = node.operand;
    } else node = node.expression;
  }
  if (!ts.isBinaryExpression(node)) return false;
  if (negated && offers('u32')) return true;
  const outward = (n: ts.Node): ts.Node => {
    let u = n;
    while (ts.isParenthesizedExpression(u.parent)) u = u.parent;
    return u;
  };
  let use = outward(at);
  let p = use.parent;
  if (ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.MinusToken) {
    if (offers('u32')) return true;
    use = outward(p);
    p = use.parent;
  }
  const bits = [
    ts.SyntaxKind.BarToken,
    ts.SyntaxKind.AmpersandToken,
    ts.SyntaxKind.CaretToken,
    ts.SyntaxKind.LessThanLessThanToken,
    ts.SyntaxKind.GreaterThanGreaterThanToken,
    ts.SyntaxKind.BarEqualsToken,
    ts.SyntaxKind.AmpersandEqualsToken,
    ts.SyntaxKind.CaretEqualsToken,
  ];
  if (
    offers('f32') &&
    ((ts.isBinaryExpression(p) && bits.includes(p.operatorToken.kind)) ||
      (ts.isPrefixUnaryExpression(p) && p.operator === ts.SyntaxKind.TildeToken))
  ) {
    return true;
  }
  if (
    (offers('i32') || offers('u32')) &&
    ts.isBinaryExpression(p) &&
    p.right === use &&
    [
      ts.SyntaxKind.SlashToken,
      ts.SyntaxKind.PercentToken,
      ts.SyntaxKind.SlashEqualsToken,
      ts.SyntaxKind.PercentEqualsToken,
    ].includes(p.operatorToken.kind)
  ) {
    const a = constNumber(node.left);
    const b = constNumber(node.right);
    if (a !== undefined && b !== undefined && b !== 0 && Math.trunc(a / b) === 0) return true;
  }
  if (!constant) return false;
  const divisor = skipParenNodes(node.right);
  const readsConstant = (x: ts.Node): boolean =>
    (ts.isIdentifier(x) && untypedConstant(x) !== undefined) ||
    ts.forEachChild(x, (c) => (readsConstant(c) ? true : undefined)) === true;
  return !ts.isIdentifier(divisor) && containsTree(divisor) && readsConstant(divisor);
}

export function genericDivisionRemedy(
  subjects: readonly string[],
  allowed: readonly string[] = ALL_SCALARS,
  division?: { readonly node: ts.Expression; readonly constant?: boolean },
): string {
  if (division !== undefined && wrapsCannotChoose(division.node, allowed, division.constant)) {
    return NO_WRAP_REMEDY;
  }
  const forms = allowed.map((t) => (t === 'f32(i32' ? 'f32(i32(…))' : `${t}(…)`));
  const list =
    forms.length <= 1 ? (forms[0] ?? '') : `${forms.slice(0, -1).join(', ')} or ${forms.at(-1)!}`;
  return `Write ${list} around ${wrapList(subjects)} to choose the division.`;
}
