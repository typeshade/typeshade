import { SyntaxKind } from 'typescript/ast';
import type { EnumDeclaration, EnumMember, Expression, VariableDeclaration } from 'typescript/ast';
import { isBinaryExpression, isEnumMember, isNumericLiteral } from 'typescript/ast/is';
import { applied, fits, isIntegerType, type Integer } from '../../abstract-const/number-of.js';
import { writtenTypeText } from '../../abstract-const/written-syntax.js';
import { nodeRunTable } from '../../source-file/run-state.js';
import { constantNamed, declarationNamed } from './constant-named.js';
import { unparenthesized } from './form.js';

const BITS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BarToken,
  SyntaxKind.AmpersandToken,
  SyntaxKind.CaretToken,
]);

const SHIFTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.LessThanLessThanToken,
  SyntaxKind.GreaterThanGreaterThanToken,
]);

export const typeOfStep = (operator: SyntaxKind, a: Integer, b: Integer): Integer['type'] =>
  a.type ?? (SHIFTS.has(operator) ? undefined : b.type);

export const holderOfStep = (operator: SyntaxKind, a: Integer, b: Integer): Integer['type'] =>
  typeOfStep(operator, a, b) ?? (operator === SyntaxKind.LessThanLessThanToken ? 'i32' : undefined);

export function stepped(operator: SyntaxKind, a: Integer, b: Integer): number | undefined {
  if (operator === SyntaxKind.LessThanLessThanToken)
    return b.value < 0 || b.value > 31 ? NaN : a.value * 2 ** b.value;
  const unsigned = typeOfStep(operator, a, b) === 'u32';
  if (operator === SyntaxKind.GreaterThanGreaterThanToken)
    return b.value < 0 || b.value > 31 ? NaN : Math.floor(a.value / 2 ** b.value);
  const value = applied(operator, a.value, b.value);
  return unsigned && value !== undefined && BITS.has(operator) ? value >>> 0 : value;
}

function combined(operator: SyntaxKind, a: Integer, b: Integer): Integer | undefined {
  const type = typeOfStep(operator, a, b);
  const stepValue = stepped(operator, a, b);
  if (stepValue === undefined || !Number.isFinite(stepValue)) return undefined;
  const value = type === undefined ? stepValue : Math.trunc(stepValue);
  return fits(value, holderOfStep(operator, a, b)) ? { value, type } : undefined;
}

export function held(constant: VariableDeclaration): Integer | undefined {
  const value = constant.initializer && evaluated(constant.initializer);
  const written = writtenTypeText(constant, constant.getSourceFile());
  return value && written !== undefined && isIntegerType(written)
    ? { value: value.value, type: written }
    : value;
}

export function memberValue(member: EnumMember): Integer | undefined {
  const { initializer } = member;
  const { members } = member.parent as EnumDeclaration;
  const before = members[members.indexOf(member) - 1];
  const value =
    initializer === undefined
      ? before === undefined
        ? 0
        : (memberValue(before)?.value ?? Number.NaN) + 1
      : evaluated(initializer)?.value;
  return value !== undefined && fits(value, 'i32') ? { value, type: 'i32' } : undefined;
}

function read(e: Expression): Integer | undefined {
  if (isNumericLiteral(e)) return { value: Number(e.text), type: undefined };
  if (isBinaryExpression(e)) {
    const a = evaluated(e.left);
    const b = a && evaluated(e.right);
    return a && b && combined(e.operatorToken.kind, a, b);
  }
  const named = declarationNamed(e);
  if (named !== undefined && isEnumMember(named)) return memberValue(named);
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
