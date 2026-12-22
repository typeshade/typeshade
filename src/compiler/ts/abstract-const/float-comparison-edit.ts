import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { BatchItem, SourceChange } from '../remedies/contracts.js';
import { COMPARISONS } from './compared-quotient.js';
import { editedQuotient, parsedEdit } from './edited-quotient.js';
import { skipParenUp } from './syntax-lookup.js';
import { skipParenNodes } from './written-syntax.js';

const ROUNDING = 2 ** -20;

function staysBetweenIntegers(quotient: number): boolean {
  const off = Math.abs(quotient) * ROUNDING;
  const below = Math.floor(quotient);
  return quotient - off > below && quotient + off < below + 1;
}

export function floatComparisonEdit(
  division: ts.Expression,
  floatDivision: string,
  peer: string | undefined,
): SourceChange | undefined {
  if (peer !== 'i32' && peer !== 'u32') return undefined;
  const use = skipParenUp(division);
  const comparison = use.parent;
  if (!ts.isBinaryExpression(comparison)) return undefined;
  if (!COMPARISONS.has(comparison.operatorToken.kind)) return undefined;
  const edited = parsedEdit(floatDivision);
  const quotient = edited && editedQuotient(edited, division);
  if (quotient?.type !== 'f32' || quotient.known === undefined) return undefined;
  if (!staysBetweenIntegers(quotient.known.ts)) return undefined;
  const first = comparison.left === use;
  const other = skipParenNodes(first ? comparison.right : comparison.left);
  const converted = `f32(${other.getText().replace(/\s+/g, ' ')})`;
  const operator = comparison.operatorToken.getText();
  return {
    start: comparison.getStart(),
    end: comparison.getEnd(),
    text: first
      ? `${floatDivision} ${operator} ${converted}`
      : `${converted} ${operator} ${floatDivision}`,
  };
}

export const floatComparisonItem = (
  diagnostic: () => TsCompilerDiagnostic | undefined,
  change: SourceChange,
  generic: () => void,
  name: () => void = () => undefined,
): BatchItem => ({
  diagnostic,
  sets: [change, change],
  conflict: false,
  name,
  generic,
});
