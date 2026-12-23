import { SyntaxKind } from 'typescript/ast';
import type { Expression, VariableDeclaration } from 'typescript/ast';
import { isBinaryExpression, isNumericLiteral } from 'typescript/ast/is';
import { applied, fits, isIntegerType, type Integer } from '../../abstract-const/number-of.js';
import { writtenTypeText } from '../../abstract-const/written-syntax.js';
import { nodeRunTable } from '../../source-file/run-state.js';
import { constantNamed } from './constant-named.js';
import { unparenthesized } from './form.js';

const BITS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.CaretToken,
]);

export function stepped(operator: SyntaxKind, a: Integer, b: Integer): number | undefined {
  if (operator === SyntaxKind.LessThanLessThanToken)
    return b.value < 0 || b.value > 31 ? NaN : a.value * 2 ** b.value;
  const unsigned = (a.type ?? b.type) === 'u32';
  if (operator === SyntaxKind.GreaterThanGreaterThanToken)
    return b.value < 0 || b.value > 31 ? NaN : Math.floor(a.value / 2 ** b.value);
  const value = applied(operator, a.value, b.value);
  return unsigned && value !== undefined && BITS.has(operator) ? value >>> 0 : value;
}

function combined(operator: SyntaxKind, a: Integer, b: Integer): Integer | undefined {
  const type = a.type ?? b.type;
  const value = stepped(operator, a, b);
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return { value: type === undefined ? value : Math.trunc(value), type };
}

export function held(constant: VariableDeclaration): Integer | undefined {
  const value = constant.initializer && evaluated(constant.initializer);
  const written = writtenTypeText(constant, constant.getSourceFile());
  return value && written !== undefined && isIntegerType(written)
    ? { value: value.value, type: written }
    : value;
}

function read(e: Expression): Integer | undefined {
  if (isNumericLiteral(e)) return { value: Number(e.text), type: undefined };
  if (isBinaryExpression(e)) {
    const a = evaluated(e.left);
    const b = a && evaluated(e.right);
    return a && b && combined(e.operatorToken.kind, a, b);
  }
  const constant = constantNamed(e);
  return constant && held(constant);
}

const lengths = nodeRunTable<Expression, Integer | null>();

export function evaluated(written: Expression): Integer | undefined {
  const e = unparenthesized(written);
  const known = lengths.get(e);
  if (known !== undefined) return known ?? undefined;
  lengths.set(e, null);
  const found = read(e);
  if (found === undefined || !fits(found.value, found.type)) return undefined;
  lengths.set(e, found);
  return found;
}

export const fieldLength = (length: Expression): number | undefined => evaluated(length)?.value;
