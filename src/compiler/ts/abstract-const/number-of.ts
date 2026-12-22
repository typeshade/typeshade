import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { writtenByPattern } from './i32-minimum.js';
import { reassignedAnywhere } from './reassigned-anywhere.js';
import { identifiersNamed } from './syntax-lookup.js';
import { skipParenNodes, writtenTypeText } from './written-syntax.js';

const K = ts.SyntaxKind;
const DEPTH = 32;
const INTEGER = new Set(['i32', 'u32']);

function initializerOf(name: string, at: ts.Node): ts.Expression | undefined {
  const d = declarationOf(name, at);
  if (d === undefined || !ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name)) return undefined;
  const written = writtenTypeText(d, d.getSourceFile());
  if (written !== undefined && !INTEGER.has(written)) return undefined;
  if (reassignedAnywhere(d)) return undefined;
  const patterned = identifiersNamed(d.getSourceFile(), name).some(
    (use) => use !== d.name && writtenByPattern(use) && declarationOf(name, use) === d,
  );
  return patterned ? undefined : d.initializer;
}

function integerConversion(n: ts.Expression): { type: string; of: ts.Expression } | undefined {
  if (!ts.isCallExpression(n) || !ts.isIdentifier(n.expression)) return undefined;
  return INTEGER.has(n.expression.text) && n.arguments.length === 1
    ? { type: n.expression.text, of: n.arguments[0]! }
    : undefined;
}

export function applied(op: ts.SyntaxKind, a: number, b: number): number | undefined {
  switch (op) {
    case K.PlusToken:
      return a + b;
    case K.MinusToken:
      return a - b;
    case K.AsteriskToken:
      return a * b;
    case K.SlashToken:
      return a / b;
    case K.PercentToken:
      return a % b;
    case K.BarToken:
      return a | b;
    case K.AmpersandToken:
      return a & b;
    case K.CaretToken:
      return a ^ b;
    case K.LessThanLessThanToken:
      return a << b;
    case K.GreaterThanGreaterThanToken:
      return a >> b;
    default:
      return undefined;
  }
}

const OF_INTEGERS = new Set([K.SlashToken, K.PercentToken]);

export function integerOf(e: ts.Expression, at?: ts.Node, depth = 0): number | undefined {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return undefined;
  const next = (x: ts.Expression): number | undefined => integerOf(x, at, depth + 1);
  if (ts.isNumericLiteral(n)) return Number.isInteger(Number(n.text)) ? Number(n.text) : undefined;
  if (ts.isIdentifier(n)) {
    const held = initializerOf(n.text, at ?? n);
    return held === undefined ? undefined : integerOf(held, undefined, depth + 1);
  }
  if (ts.isPrefixUnaryExpression(n)) {
    const x = next(n.operand);
    if (x === undefined) return undefined;
    return n.operator === K.MinusToken ? -x : n.operator === K.TildeToken ? ~x : undefined;
  }
  const conversion = integerConversion(n);
  if (conversion !== undefined) {
    const x = next(conversion.of);
    return x === undefined ? undefined : conversion.type === 'i32' ? x | 0 : x >>> 0;
  }
  if (!ts.isBinaryExpression(n)) return undefined;
  const op = n.operatorToken.kind;
  const typed = [n.left, n.right].some((x) => integerConversion(skipParenNodes(x)) !== undefined);
  if (OF_INTEGERS.has(op) && !typed) return undefined;
  const [a, b] = [next(n.left), next(n.right)];
  if (a === undefined || b === undefined || (OF_INTEGERS.has(op) && b === 0)) return undefined;
  const value = applied(op, a, b);
  return value === undefined ? undefined : Math.trunc(value);
}

export function provenNonZero(e: ts.Expression, at?: ts.Node, depth = 0): boolean {
  const n = skipParenNodes(e);
  if (depth > DEPTH) return false;
  const value = integerOf(n, at);
  if (value !== undefined) return (value | 0) !== 0;
  const next = (x: ts.Expression): boolean => provenNonZero(x, at, depth + 1);
  if (ts.isIdentifier(n)) {
    const held = initializerOf(n.text, at ?? n);
    return held !== undefined && provenNonZero(held, undefined, depth + 1);
  }
  if (ts.isConditionalExpression(n)) return next(n.whenTrue) && next(n.whenFalse);
  if (ts.isPrefixUnaryExpression(n)) return n.operator === K.MinusToken && next(n.operand);
  if (ts.isBinaryExpression(n)) {
    return n.operatorToken.kind === K.BarToken && (next(n.left) || next(n.right));
  }
  const conversion = integerConversion(n);
  return conversion !== undefined && next(conversion.of);
}
