import ts from 'typescript';
import { F32_MAX } from '../../../core/f32-max.js';

export function literalPastF32Sentence(
  node: ts.NumericLiteral,
  sourceFile: ts.SourceFile,
): string | undefined {
  const v = Number(node.text);
  if (!(Math.abs(v) > F32_MAX)) return undefined;
  const shown = Number.isFinite(v) ? node.text : node.getText(sourceFile);
  return (
    `${shown} is outside the range of f32 (about ±3.4e38), and there is no wider ` +
    `type here for it to take.`
  );
}
