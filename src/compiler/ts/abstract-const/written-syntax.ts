import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryOperator,
  Block,
  CallExpression,
  Expression,
  Identifier,
  Node,
  NumericLiteral,
  SignatureDeclaration,
  SourceFile,
  TypeNode,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isExpression,
  isForInStatement,
  isForOfStatement,
  isFunctionLike,
  isIdentifier,
  isNumericLiteral,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAssignment,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isSpreadElement,
} from 'typescript/ast/is';
import { hasNoWrittenResult, hasNoWrittenType } from '../written-annotation.js';

type Scalar = 'f32' | 'i32' | 'u32';

export function scalarOfTypeText(text: string): Scalar | undefined {
  const t = text.replace(/\s+/g, '');
  if (t === 'f32' || t === 'i32' || t === 'u32') return t;
  const m = /^vec[234]([fiu])$|^vec[234]<([fiu])32>$/.exec(t);
  if (m !== null) return `${(m[1] ?? m[2])!}32` as Scalar;
  if (/^vec[234]$/.test(t)) return 'f32';
  return undefined;
}

export function skipParenNodes(node: Expression): Expression {
  return isParenthesizedExpression(node) ? skipParenNodes(node.expression) : node;
}

export function writtenNumber(node: Expression): number | undefined {
  const n = skipParenNodes(node);
  if (isNumericLiteral(n)) return Number(n.text);
  if (isPrefixUnaryExpression(n) && n.operator === SyntaxKind.MinusToken) {
    const v = writtenNumber(n.operand);
    return v === undefined ? undefined : -v;
  }
  return undefined;
}

export const isBigNumber = (v: number): boolean => v > 2147483647 && v <= 4294967295;

export function constantTree(node: Expression): boolean {
  const n = skipParenNodes(node);
  if (writtenNumber(n) !== undefined) return true;
  if (isPrefixUnaryExpression(n)) return constantTree(n.operand);
  return isBinaryExpression(n) && constantTree(n.left) && constantTree(n.right);
}

export function writtenBitTree(node: Expression): boolean {
  const n = skipParenNodes(node);
  const leaf = (e: Expression): boolean => writtenNumber(e) !== undefined || writtenBitTree(e);
  if (isPrefixUnaryExpression(n)) {
    return (
      (n.operator === SyntaxKind.TildeToken && leaf(n.operand)) ||
      (n.operator === SyntaxKind.MinusToken && writtenBitTree(n.operand))
    );
  }
  if (!isBinaryExpression(n)) return false;
  const k = n.operatorToken.kind;
  const bit =
    k === SyntaxKind.BarToken ||
    k === SyntaxKind.AmpersandToken ||
    k === SyntaxKind.CaretToken ||
    k === SyntaxKind.LessThanLessThanToken ||
    k === SyntaxKind.GreaterThanGreaterThanToken;
  return bit && leaf(n.left) && leaf(n.right);
}

export function returnsOf(body: Block): Expression[] {
  const returns: Expression[] = [];
  const walk = (x: Node): void => {
    if (isReturnStatement(x) && x.expression !== undefined) returns.push(x.expression);
    else if (!isFunctionLike(x)) x.forEachChild(walk);
  };
  body.forEachChild(walk);
  return returns;
}

export const COMPOUND_BASE = new Map<SyntaxKind, BinaryOperator>([
  [SyntaxKind.PlusEqualsToken, SyntaxKind.PlusToken],
  [SyntaxKind.MinusEqualsToken, SyntaxKind.MinusToken],
  [SyntaxKind.AsteriskEqualsToken, SyntaxKind.AsteriskToken],
  [SyntaxKind.BarEqualsToken, SyntaxKind.BarToken],
  [SyntaxKind.AmpersandEqualsToken, SyntaxKind.AmpersandToken],
  [SyntaxKind.CaretEqualsToken, SyntaxKind.CaretToken],
  [SyntaxKind.LessThanLessThanEqualsToken, SyntaxKind.LessThanLessThanToken],
]);

export const ARITH: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.AsteriskToken,
  SyntaxKind.SlashToken,
  SyntaxKind.PercentToken,
]);

export const isShift = (k: SyntaxKind): boolean =>
  k === SyntaxKind.LessThanLessThanToken || k === SyntaxKind.GreaterThanGreaterThanToken;

export const BITWISE: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.AmpersandToken,
  SyntaxKind.BarToken,
  SyntaxKind.CaretToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

export function integerWrittenLiteral(node: NumericLiteral): boolean {
  const written = node.getText();
  return /^0[xXbBoO]/.test(written) || !/[.eE]/.test(written);
}

export function typeScriptBitOp(k: SyntaxKind, x: number, y: number): number {
  switch (k) {
    case SyntaxKind.BarToken:
      return x | y;
    case SyntaxKind.AmpersandToken:
      return x & y;
    case SyntaxKind.CaretToken:
      return x ^ y;
    case SyntaxKind.LessThanLessThanToken:
      return x << (y & 31);
    default:
      return x >> (y & 31);
  }
}

const BIT_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.CaretToken,
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
  SyntaxKind.BarEqualsToken,
  SyntaxKind.AmpersandEqualsToken,
  SyntaxKind.CaretEqualsToken,
  SyntaxKind.LessThanLessThanEqualsToken,
  SyntaxKind.GreaterThanGreaterThanEqualsToken,
]);

export function bitOperands(n: Node): Expression[] {
  if (isBinaryExpression(n) && BIT_OPERATORS.has(n.operatorToken.kind)) {
    return [skipParenNodes(n.left), skipParenNodes(n.right)];
  }
  if (isPrefixUnaryExpression(n) && n.operator === SyntaxKind.TildeToken) {
    return [skipParenNodes(n.operand)];
  }
  return [];
}

export function isTreeSource(n: Node, typed: (e: Expression) => boolean): boolean {
  if (isNumericLiteral(n)) return isBigNumber(Number(n.text));
  const operands = bitOperands(n);
  return operands.length > 0 && !operands.some(typed);
}

export function eachValueChild<T>(
  node: Node,
  visit: (child: Node) => T | undefined,
): T | undefined {
  if (isElementAccessExpression(node)) return visit(node.expression);
  if (isConditionalExpression(node)) return visit(node.whenTrue) ?? visit(node.whenFalse);
  if (
    isCallExpression(node) &&
    isIdentifier(node.expression) &&
    node.expression.text === 'select' &&
    node.arguments.length === 3
  ) {
    return visit(node.arguments[0]!) ?? visit(node.arguments[1]!);
  }
  return node.forEachChild(visit);
}

const PATTERN_PARTS = (n: Node): boolean =>
  isArrayLiteralExpression(n) ||
  isObjectLiteralExpression(n) ||
  isPropertyAssignment(n) ||
  isShorthandPropertyAssignment(n) ||
  isSpreadElement(n) ||
  isParenthesizedExpression(n);

export function destructuringSource(target: Node): Expression | undefined {
  let n = target;
  while (PATTERN_PARTS(n.parent)) n = n.parent;
  if (n === target) return undefined;
  const p = n.parent;
  if (isBinaryExpression(p) && p.left === n) {
    return p.operatorToken.kind === SyntaxKind.EqualsToken ? p.right : undefined;
  }
  return (isForOfStatement(p) || isForInStatement(p)) && p.initializer === n
    ? p.expression
    : undefined;
}

export function containsPart(e: Node, part: (e: Expression) => boolean): boolean {
  if (isExpression(e) && part(e)) return true;
  return e.forEachChild((c) => (containsPart(c, part) ? true : undefined)) === true;
}

const PEER_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  ...[SyntaxKind.PlusToken, SyntaxKind.MinusToken, SyntaxKind.AsteriskToken],
  ...[SyntaxKind.BarToken, SyntaxKind.AmpersandToken, SyntaxKind.CaretToken],
  ...[SyntaxKind.LessThanToken, SyntaxKind.LessThanEqualsToken],
  ...[SyntaxKind.GreaterThanToken, SyntaxKind.GreaterThanEqualsToken],
  ...[SyntaxKind.EqualsEqualsEqualsToken, SyntaxKind.ExclamationEqualsEqualsToken],
]);

const JOINED_BOTH: ReadonlySet<SyntaxKind> = new Set([
  ...[SyntaxKind.PlusToken, SyntaxKind.MinusToken, SyntaxKind.AsteriskToken],
  ...[SyntaxKind.SlashToken, SyntaxKind.PercentToken],
  ...[SyntaxKind.BarToken, SyntaxKind.AmpersandToken, SyntaxKind.CaretToken],
]);

const JOINED_LEFT: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

const STORE_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  ...[SyntaxKind.EqualsToken, SyntaxKind.PlusEqualsToken, SyntaxKind.MinusEqualsToken],
  ...[SyntaxKind.AsteriskEqualsToken, SyntaxKind.BarEqualsToken],
  ...[SyntaxKind.AmpersandEqualsToken, SyntaxKind.CaretEqualsToken],
]);

function isSelectCall(n: Node): n is CallExpression {
  return (
    isCallExpression(n) &&
    isIdentifier(n.expression) &&
    n.expression.text === 'select' &&
    n.arguments.length === 3
  );
}

function joinedIdentifiers(e: Expression): Identifier[] {
  const n = skipParenNodes(e);
  if (isIdentifier(n)) return [n];
  if (
    isPrefixUnaryExpression(n) &&
    (n.operator === SyntaxKind.MinusToken || n.operator === SyntaxKind.TildeToken)
  ) {
    return joinedIdentifiers(n.operand);
  }
  if (isBinaryExpression(n)) {
    const k = n.operatorToken.kind;
    if (JOINED_LEFT.has(k)) return joinedIdentifiers(n.left);
    return JOINED_BOTH.has(k) ? [...joinedIdentifiers(n.left), ...joinedIdentifiers(n.right)] : [];
  }
  if (isConditionalExpression(n)) {
    return [...joinedIdentifiers(n.whenTrue), ...joinedIdentifiers(n.whenFalse)];
  }
  return isSelectCall(n)
    ? [...joinedIdentifiers(n.arguments[0]!), ...joinedIdentifiers(n.arguments[1]!)]
    : [];
}

export function peerOperands(n: Node): (readonly [Identifier, Expression])[] {
  if (isBinaryExpression(n) && STORE_OPERATORS.has(n.operatorToken.kind)) {
    const target = skipParenNodes(n.left);
    if (!isIdentifier(target)) return [];
    return joinedIdentifiers(n.right)
      .filter((id) => id.text !== target.text)
      .map((id) => [id, target] as const);
  }
  let sides: readonly [Expression, Expression] | undefined;
  if (isBinaryExpression(n) && PEER_OPERATORS.has(n.operatorToken.kind)) {
    sides = [n.left, n.right];
  } else if (isConditionalExpression(n)) {
    sides = [n.whenTrue, n.whenFalse];
  } else if (isSelectCall(n)) {
    sides = [n.arguments[0]!, n.arguments[1]!];
  }
  if (sides === undefined) return [];
  const [l, r] = [skipParenNodes(sides[0]), skipParenNodes(sides[1])];
  return [
    ...(isNumericLiteral(r) ? [] : joinedIdentifiers(l).map((id) => [id, r] as const)),
    ...(isNumericLiteral(l) ? [] : joinedIdentifiers(r).map((id) => [id, l] as const)),
  ];
}

export function isBitwise(node: Node): boolean {
  return (
    (isBinaryExpression(node) && BITWISE.has(node.operatorToken.kind)) ||
    (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.TildeToken)
  );
}

export function wrapList(subjects: readonly string[]): string {
  const quoted = [...new Set(subjects)].map((s) => `"${s}"`);
  if (quoted.length <= 1) return quoted[0] ?? 'an operand';
  return `each of ${quoted.slice(0, -1).join(', ')} and ${quoted[quoted.length - 1]!}`;
}

export function maskValue(
  node: Expression,
  constantOf: (id: Identifier) => readonly [Expression, boolean] | undefined,
  declared = false,
): number | undefined {
  const n = skipParenNodes(node);
  const constant = isIdentifier(n) ? constantOf(n) : undefined;
  if (constant !== undefined) return maskValue(constant[0], constantOf, constant[1]);
  const call = isCallExpression(n) && /^[iu]32$/.test(n.expression.getText()) ? n : undefined;
  const v = declared ? writtenNumber(n) : call && writtenNumber(call.arguments[0]!);
  return v !== undefined && Number.isInteger(v) && v >= 0 && v <= 0x7fffffff ? v : undefined;
}

export interface LiteralOne {
  readonly kind: 'one';
}

export const ONE: LiteralOne = { kind: 'one' };

export const isLiteralOne = (x: object): x is LiteralOne => x === ONE;

export const COUNTING_BUILTINS = new Set([
  'countOneBits',
  'countLeadingZeros',
  'countTrailingZeros',
]);

export function constantValue(
  node: Expression,
  initializerOf: (id: Identifier) => Expression | undefined,
  depth = 0,
): number | undefined {
  const n = skipParenNodes(node);
  if (depth > 32) return undefined;
  const v = writtenNumber(n);
  if (v !== undefined) return v;
  if (isIdentifier(n)) {
    const init = initializerOf(n);
    return init === undefined ? undefined : constantValue(init, initializerOf, depth + 1);
  }
  if (isPrefixUnaryExpression(n)) {
    const x = constantValue(n.operand, initializerOf, depth + 1);
    if (x === undefined) return undefined;
    return n.operator === SyntaxKind.MinusToken
      ? -x
      : n.operator === SyntaxKind.TildeToken
        ? ~x
        : undefined;
  }
  if (!isBinaryExpression(n)) return undefined;
  const a = constantValue(n.left, initializerOf, depth + 1);
  const b = constantValue(n.right, initializerOf, depth + 1);
  if (a === undefined || b === undefined) return undefined;
  switch (n.operatorToken.kind) {
    case SyntaxKind.PlusToken:
      return a + b;
    case SyntaxKind.MinusToken:
      return a - b;
    case SyntaxKind.AsteriskToken:
      return a * b;
    case SyntaxKind.BarToken:
      return a | b;
    case SyntaxKind.AmpersandToken:
      return a & b;
    case SyntaxKind.CaretToken:
      return a ^ b;
    case SyntaxKind.LessThanLessThanToken:
      return a << (b & 31);
    case SyntaxKind.GreaterThanGreaterThanToken:
      return a >> (b & 31);
    default:
      return undefined;
  }
}

export function reachedBy(
  entries: readonly (readonly [Node, readonly Expression[]])[],
  reads: (id: Identifier, reached: ReadonlySet<Node>) => boolean,
): Set<Node> {
  const reached = new Set<Node>();
  const holds = (e: Node): boolean =>
    (isNumericLiteral(e) && isBigNumber(Number(e.text))) ||
    (isIdentifier(e) && reads(e, reached)) ||
    eachValueChild(e, (c) => (holds(c) ? true : undefined)) === true;
  for (let more = true; more;) {
    more = false;
    for (const [d, exprs] of entries) {
      if (!reached.has(d) && exprs.some(holds)) more = reached.add(d) !== undefined;
    }
  }
  return reached;
}

export function i32Argument(arg: Expression): Expression | undefined {
  const n = skipParenNodes(arg);
  return isCallExpression(n) && n.expression.getText() === 'i32' ? n.arguments[0] : undefined;
}

export function writtenTypeText(
  decl: { readonly type?: TypeNode; readonly name: Node },
  sourceFile: SourceFile,
): string | undefined {
  return hasNoWrittenType(decl, sourceFile) ? undefined : decl.type!.getText(sourceFile);
}

export function writtenResultText(
  fn: SignatureDeclaration,
  sourceFile: SourceFile,
): string | undefined {
  return hasNoWrittenResult(fn, sourceFile) ? undefined : fn.type!.getText(sourceFile);
}
