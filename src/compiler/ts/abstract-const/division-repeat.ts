import { ts } from '../api/index.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { NO_DIVISION } from '../remedies/contracts.js';

export function saysDivisionAgain(
  d: TsCompilerDiagnostic,
  node: ts.Node,
  sourceFile: ts.SourceFile,
): boolean {
  if (d.code !== TS_CODES.TYPE_MISMATCH || d.category !== 'error') return false;
  if (d.message.includes(NO_DIVISION)) return false;
  const [start, end] = [node.getStart(sourceFile), node.getEnd()];
  if (d.start <= start && d.start + d.length >= end) return true;
  return (
    ts.isBinaryExpression(node) &&
    d.start >= start &&
    d.start + d.length <= end &&
    d.message.startsWith(`Type mismatch: cannot ${node.operatorToken.getText(sourceFile)} `)
  );
}
