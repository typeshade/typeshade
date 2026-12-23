import { SyntaxKind } from 'typescript/ast';
import { isCompound, isRefused, needsRun } from './values.js';
import type { Value } from './values.js';

type Primitive = number;

const BINARY: ReadonlyMap<SyntaxKind, (a: Primitive, b: Primitive) => Value> = new Map<
  SyntaxKind,
  (a: Primitive, b: Primitive) => Value
>([
  [SyntaxKind.PlusToken, (a, b) => a + b],
  [SyntaxKind.MinusToken, (a, b) => a - b],
  [SyntaxKind.AsteriskToken, (a, b) => a * b],
  [SyntaxKind.SlashToken, (a, b) => a / b],
  [SyntaxKind.PercentToken, (a, b) => a % b],
  [SyntaxKind.AsteriskAsteriskToken, (a, b) => a ** b],
  [SyntaxKind.AmpersandToken, (a, b) => a & b],
  [SyntaxKind.BarToken, (a, b) => a | b],
  [SyntaxKind.CaretToken, (a, b) => a ^ b],
  [SyntaxKind.LessThanLessThanToken, (a, b) => a << b],
  [SyntaxKind.GreaterThanGreaterThanToken, (a, b) => a >> b],
  [SyntaxKind.GreaterThanGreaterThanGreaterThanToken, (a, b) => a >>> b],
  [SyntaxKind.LessThanToken, (a, b) => a < b],
  [SyntaxKind.LessThanEqualsToken, (a, b) => a <= b],
  [SyntaxKind.GreaterThanToken, (a, b) => a > b],
  [SyntaxKind.GreaterThanEqualsToken, (a, b) => a >= b],
  [SyntaxKind.EqualsEqualsEqualsToken, (a, b) => a === b],
  [SyntaxKind.ExclamationEqualsEqualsToken, (a, b) => a !== b],
  [SyntaxKind.EqualsEqualsToken, (a, b) => a == b],
  [SyntaxKind.ExclamationEqualsToken, (a, b) => a != b],
]);

const UNARY: ReadonlyMap<SyntaxKind, (a: Primitive) => Value> = new Map<
  SyntaxKind,
  (a: Primitive) => Value
>([
  [SyntaxKind.MinusToken, (a) => -a],
  [SyntaxKind.PlusToken, (a) => +a],
  [SyntaxKind.TildeToken, (a) => ~a],
]);

function compoundOperand(value: Value): Value | undefined {
  if (isRefused(value)) return value;
  if (!isCompound(value)) return undefined;
  const what =
    value.of === 'array' ? 'an array' : `a${value.of === 'object' ? 'n' : ''} ${value.of}`;
  return needsRun(`it converts ${what} to a number`);
}

function guarded(apply: () => Value): Value {
  try {
    return apply();
  } catch (error) {
    return needsRun(`it throws ${(error as Error).name}`);
  }
}

export function binary(operator: SyntaxKind, left: Value, right: Value): Value | 'no-operator' {
  const apply = BINARY.get(operator);
  if (apply === undefined) return 'no-operator';
  return (
    compoundOperand(left) ??
    compoundOperand(right) ??
    guarded(() => apply(left as Primitive, right as Primitive))
  );
}

export function unary(operator: SyntaxKind, operand: Value): Value | 'no-operator' {
  if (operator === SyntaxKind.ExclamationToken) return isRefused(operand) ? operand : !operand;
  const apply = UNARY.get(operator);
  if (apply === undefined) return 'no-operator';
  return compoundOperand(operand) ?? guarded(() => apply(operand as Primitive));
}
