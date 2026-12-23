import type { Expression } from 'typescript/ast';
import { isBinaryExpression } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { BatchItem, SourceChange } from '../remedies/contracts.js';
import { writtenText } from '../written-context.js';
import { COMPARISONS } from './compared-quotient.js';
import { editedQuotient, parsedEdit } from './edited-quotient.js';
import { skipParenUp } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

const ROUNDING = 2 ** -20;
const SMALLEST_NORMAL_F32 = 2 ** -126;

function staysBetweenIntegers(quotient: number): boolean {
  if (Math.abs(quotient) < SMALLEST_NORMAL_F32) return false;
  const off = Math.abs(quotient) * ROUNDING;
  const below = Math.floor(quotient);
  return quotient - off > below && quotient + off < below + 1;
}

export function floatComparisonEdit(
  division: Expression,
  floatDivision: string,
  peer: string | undefined,
): SourceChange | undefined {
  if (peer !== 'i32' && peer !== 'u32') return undefined;
  const use = skipParenUp(division);
  const comparison = use.parent;
  if (!isBinaryExpression(comparison)) return undefined;
  if (!COMPARISONS.has(comparison.operatorToken.kind)) return undefined;
  const edited = parsedEdit(floatDivision);
  const quotient = edited && editedQuotient(edited, division);
  if (quotient?.type !== 'f32' || quotient.known === undefined) return undefined;
  if (!staysBetweenIntegers(quotient.known.ts)) return undefined;
  const first = comparison.left === use;
  const other = skipParenNodes(first ? comparison.right : comparison.left);
  const converted = `f32(${writtenText(other).replace(/\s+/g, ' ')})`;
  const operator = comparison.operatorToken.getText();
  const text = first
    ? `${floatDivision} ${operator} ${converted}`
    : `${converted} ${operator} ${floatDivision}`;
  return parsedEdit(text) === undefined
    ? undefined
    : { start: comparison.getStart(), end: comparison.getEnd(), text };
}

interface Refusal {
  readonly diagnostic: () => TsCompilerDiagnostic | undefined;
  readonly name?: (change: SourceChange) => void;
  readonly generic: () => void;
}

export function floatComparisonItem(
  division: Expression,
  floatDivision: string,
  peer: string | undefined,
  { diagnostic, name, generic }: Refusal,
): BatchItem | undefined {
  const change = floatComparisonEdit(division, floatDivision, peer);
  if (change === undefined) return undefined;
  const sets = [change, change] as const;
  return { diagnostic, sets, conflict: false, name: () => name?.(change), generic };
}
