import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isIdentifier,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { writtenSource } from '../../compiler/ts/patterns/written-parts.js';
import { hasOperator } from './erasing-operators.js';

function valuesIn(value: Expression): Expression[] {
  const source = writtenSource(value);
  if (isArrayLiteralExpression(source)) return [...source.elements].flatMap(valuesIn);
  if (isObjectLiteralExpression(source))
    return [...source.properties].flatMap((p) =>
      isPropertyAssignment(p) ? valuesIn(p.initializer) : [],
    );
  return [source];
}

export function patternValueCandidates(sourceFile: SourceFile): Expression[] {
  const out: Expression[] = [];
  const visit = (node: Node): void => {
    if (
      isVariableDeclaration(node) &&
      !isIdentifier(node.name) &&
      node.type === undefined &&
      node.initializer !== undefined
    )
      out.push(...valuesIn(node.initializer).filter(hasOperator));
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}
