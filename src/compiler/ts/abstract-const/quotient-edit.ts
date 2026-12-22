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

const editedValue = (r: QuotientRefusal, type: 'u32' | 'i32'): number | undefined =>
  r.readings.unproven === true || !Number.isFinite(r.readings.ts)
    ? undefined
    : type === 'i32'
      ? r.readings.ts | 0
      : r.readings.ts >>> 0;

const constantOf = (node: ts.Expression): number | undefined =>
  constantValue(node, (id) => untypedConstant(id)?.initializer);

function exactQuotient(
  division: ts.BinaryExpression,
  r: QuotientRefusal,
  type: 'u32' | 'i32',
): boolean {
  const own = skipParenNodes(r.node);
  const left = skipParenNodes(division.left) === own;
  const value = editedValue(r, type);
  const other = constantOf(left ? division.right : division.left);
  if (value === undefined || other === undefined) return false;
  const q = left ? value / other : other / value;
  const [low, high] = RANGE[type];
  return Number.isInteger(q) && q >= low && q <= high;
}

export function editKeepsQuotient(r: QuotientRefusal, type: 'u32' | 'i32'): boolean {
  if (!DIVISIONS.has(r.operator) || !ts.isBinaryExpression(r.operation)) return true;
  if (exactQuotient(r.operation, r, type)) return true;
  return type === 'i32' && r.operator === '/' && readAsI32Bits(r.operation);
}
