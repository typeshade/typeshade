import type { EntityName, Expression, HeritageClauseElement } from 'typescript/ast';
import { isExpressionWithTypeArguments } from 'typescript/ast/is';

export function heritageTarget(element: HeritageClauseElement): Expression | EntityName {
  return isExpressionWithTypeArguments(element) ? element.expression : element.typeName;
}
