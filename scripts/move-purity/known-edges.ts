import type {
  ArrayLiteralExpression,
  Expression,
  SourceFile,
  Statement,
  VariableStatement,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isAsExpression,
  isIdentifier,
  isParenthesizedExpression,
  isSatisfiesExpression,
  isStringLiteralLikeNode,
  isVariableStatement,
} from 'typescript/ast/is';

export const LAYER_POLICY_PATH = 'scripts/code-shape/layer-policy.test.ts';

function unwrap(expression: Expression): Expression {
  let current = expression;
  while (
    isAsExpression(current) ||
    isSatisfiesExpression(current) ||
    isParenthesizedExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function knownStatement(
  source: SourceFile,
): { statement: VariableStatement; array: ArrayLiteralExpression } | undefined {
  for (const statement of source.statements) {
    if (!isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (!isIdentifier(declaration.name) || declaration.name.text !== 'KNOWN') continue;
      const initializer = declaration.initializer && unwrap(declaration.initializer);
      if (initializer && isArrayLiteralExpression(initializer)) {
        return { statement, array: initializer };
      }
    }
  }
  return undefined;
}

export function knownEdges(source: SourceFile | undefined): Set<string> {
  const edges = new Set<string>();
  const known = source && knownStatement(source);
  for (const element of known?.array.elements ?? []) {
    if (isStringLiteralLikeNode(element)) edges.add(element.text);
  }
  return edges;
}

export function textWithoutKnownEdges(
  source: SourceFile,
  statement: Statement,
  from: number,
  to: number,
): string | undefined {
  const known = knownStatement(source);
  if (!known || known.statement !== statement) return undefined;
  const { array } = known;
  let inner = source.text.slice(array.getStart(source), array.end);
  const offset = array.getStart(source);
  const removals = array.elements
    .filter(isStringLiteralLikeNode)
    .map((element) => [element.getStart(source) - offset, element.end - offset] as const)
    .reverse();
  for (const [start, end] of removals) inner = inner.slice(0, start) + inner.slice(end);
  const empty = inner.replace(/[\s,]/g, '');
  return source.text.slice(from, array.getStart(source)) + empty + source.text.slice(array.end, to);
}
