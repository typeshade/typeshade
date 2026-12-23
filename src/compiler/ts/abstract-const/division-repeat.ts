import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { NO_DIVISION } from '../remedies/contracts.js';

const NEGATIVE_FOR_U32 = / -\d+ is outside u32, /;

export function saysDivisionAgain(
  d: TsCompilerDiagnostic,
  node: ts.Node,
  sourceFile: ts.SourceFile,
): boolean {
  if (d.code !== TS_CODES.TYPE_MISMATCH || d.category !== 'error') return false;
  if (d.message.includes(NO_DIVISION)) return false;
  const [start, end] = [node.getStart(sourceFile), node.getEnd()];
  if (d.start <= start && d.start + d.length >= end) return true;
  if (d.start >= start && d.start + d.length <= end && NEGATIVE_FOR_U32.test(d.message))
    return true;
  return (
    ts.isBinaryExpression(node) &&
    d.start >= start &&
    d.start + d.length <= end &&
    d.message.startsWith(`Type mismatch: cannot ${node.operatorToken.getText(sourceFile)} `)
  );
}

export function dropQuotientReads(
  reads: readonly ts.Node[],
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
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
