import type { Expression, SourceFile } from 'typescript/ast';
import {
  isObjectLiteralExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
} from 'typescript/ast/is';

export function filterOnly(options: Expression, sf: SourceFile): boolean {
  return (
    isObjectLiteralExpression(options) &&
    options.properties.length > 0 &&
    options.properties.every(
      (p) =>
        (isPropertyAssignment(p) || isShorthandPropertyAssignment(p)) &&
        p.name.getText(sf) === 'diagnostic',
    )
  );
}
