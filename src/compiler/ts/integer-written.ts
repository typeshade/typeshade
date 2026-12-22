import type { NumericLiteral } from 'typescript/ast';

export function isIntegerWritten(node: NumericLiteral): boolean {
  const written = node.getText();
  return /^0[xXbBoO]/.test(written) || !/[.eE]/.test(written);
}
