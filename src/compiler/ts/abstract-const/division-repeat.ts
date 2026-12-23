import type { Node, SourceFile } from 'typescript/ast';
import { isBinaryExpression } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { NO_DIVISION } from '../remedies/contracts.js';
import { readingsRefusalsOf } from './readings-refusals.js';

const NEGATIVE_FOR_U32 = / -\d+ is outside u32, /;

export function saysDivisionAgain(
  d: TsCompilerDiagnostic,
  node: Node,
  sourceFile: SourceFile,
): boolean {
  if (d.code !== TS_CODES.TYPE_MISMATCH || d.category !== 'error') return false;
  if (d.message.includes(NO_DIVISION)) return false;
  const [start, end] = [node.getStart(sourceFile), node.getEnd()];
  if (d.start <= start && d.start + d.length >= end) return true;
  if (d.start >= start && d.start + d.length <= end && NEGATIVE_FOR_U32.test(d.message))
    return true;
  return (
    isBinaryExpression(node) &&
    d.start >= start &&
    d.start + d.length <= end &&
    d.message.startsWith(`Type mismatch: cannot ${node.operatorToken.getText(sourceFile)} `)
  );
}

export function dropQuotientReads(
  reads: readonly Node[],
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
): void {
  if (reads.length > 0 && diagnostics.some((d) => d.message.includes(NO_DIVISION))) {
    for (let i = diagnostics.length - 1; i >= 0; i--) {
      const d = diagnostics[i]!;
      if (
        (d.code === TS_CODES.TYPE_MISMATCH || d.code === TS_CODES.MATH_ARGUMENT) &&
        !d.message.includes(NO_DIVISION) &&
        reads.some((r) => {
          const start = r.getStart(sourceFile);
          return d.start <= start && d.start + d.length >= r.getEnd();
        })
      ) {
        diagnostics.splice(i, 1);
      }
    }
  }
}

export function dropOperandReadings(
  division: Node,
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
): void {
  for (const r of readingsRefusalsOf.get(sourceFile) ?? []) {
    const at = r.operation === division ? diagnostics.indexOf(r.diagnostic) : -1;
    if (at >= 0) diagnostics.splice(at, 1);
  }
}
