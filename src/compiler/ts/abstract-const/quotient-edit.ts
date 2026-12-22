import ts from 'typescript';
import { constantValue, skipParenNodes } from './written-syntax.js';
import { untypedConstant } from './typed-node.js';

interface QuotientRefusal {
  readonly node: ts.Expression;
  readonly operation: ts.Node;
  readonly operator: string;
  readonly readings: { readonly ts: number; readonly unproven?: boolean };
}

const DIVISIONS = new Set(['/', '/=']);

const BIT_READERS = new Set([
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.CaretToken,
]);

const SHIFT_READERS = new Set([
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
]);

const RANGE = { i32: [-2147483648, 2147483647], u32: [0, 4294967295] } as const;

const outward = (n: ts.Node): ts.Node => {
  let u = n;
  while (ts.isParenthesizedExpression(u.parent)) u = u.parent;
  return u;
};

function readAsI32Bits(division: ts.BinaryExpression): boolean {
  const use = outward(division);
  const p = use.parent;
  if (ts.isPrefixUnaryExpression(p)) return p.operator === ts.SyntaxKind.TildeToken;
  if (!ts.isBinaryExpression(p)) return false;
  const kind = p.operatorToken.kind;
  return BIT_READERS.has(kind) || (SHIFT_READERS.has(kind) && p.left === use);
}

function editedValue(
  r: QuotientRefusal,
  type: 'u32' | 'i32',
  declared: boolean,
): number | undefined {
  if (r.readings.unproven === true || !Number.isFinite(r.readings.ts)) return undefined;
  const value = type === 'i32' ? r.readings.ts | 0 : r.readings.ts >>> 0;
  return declared && value !== r.readings.ts ? undefined : value;
}

const constantOf = (node: ts.Expression): number | undefined =>
  constantValue(node, (id) => untypedConstant(id)?.initializer);

const treeIsDividend = (division: ts.BinaryExpression, r: QuotientRefusal): boolean =>
  skipParenNodes(division.left) === skipParenNodes(r.node);

function exactQuotient(
  division: ts.BinaryExpression,
  r: QuotientRefusal,
  type: 'u32' | 'i32',
  declared: boolean,
): boolean {
  const left = treeIsDividend(division, r);
  const value = editedValue(r, type, declared);
  const other = constantOf(left ? division.right : division.left);
  if (value === undefined || other === undefined) return false;
  const q = left ? value / other : other / value;
  const [low, high] = RANGE[type];
  return Number.isInteger(q) && q >= low && q <= high;
}

function divisorKnownNonZero(division: ts.BinaryExpression, r: QuotientRefusal): boolean {
  if (!treeIsDividend(division, r)) return false;
  const divisor = constantOf(division.right);
  return divisor !== undefined && divisor !== 0;
}

export function editKeepsQuotient(
  r: QuotientRefusal,
  type: 'u32' | 'i32',
  declared: boolean,
): boolean {
  if (!DIVISIONS.has(r.operator) || !ts.isBinaryExpression(r.operation)) return true;
  if (exactQuotient(r.operation, r, type, declared)) return true;
  return (
    type === 'i32' &&
    !declared &&
    r.operator === '/' &&
    divisorKnownNonZero(r.operation, r) &&
    readAsI32Bits(r.operation)
  );
}
