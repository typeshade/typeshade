import type { NumericLiteral } from 'typescript/ast';
import { isExpressionStatement, isNumericLiteral } from 'typescript/ast/is';
import { parseSourceFile } from '../program/source-file.js';

export function literalOne(): NumericLiteral {
  const [statement] = parseSourceFile('/one.ts', '1').statements;
  if (statement === undefined || !isExpressionStatement(statement)) throw new Error('"1" parses');
  if (!isNumericLiteral(statement.expression)) throw new Error('"1" is a numeric literal');
  return statement.expression;
}
