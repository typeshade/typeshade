import type { Node, Statement } from 'typescript/ast';
import {
  isBlock,
  isDefaultClause,
  isExpressionStatement,
  isFunctionLike,
  isIdentifier,
  isIfStatement,
  isReturnStatement,
  isStatement,
  isSwitchStatement,
  isThrowStatement,
} from 'typescript/ast/is';
import type { Diagnostic } from 'typescript/sync';
import { nodeAtPosition } from '../positions.js';
import type { DiagnosticFilterContext } from './types.js';

const isDiscard = (statement: Statement): boolean =>
  isExpressionStatement(statement) &&
  isIdentifier(statement.expression) &&
  statement.expression.text === 'discard';

const holdsDiscard = (node: Node): boolean =>
  (isStatement(node) && isDiscard(node)) ||
  (!isFunctionLike(node) && node.forEachChild((c) => holdsDiscard(c) || undefined) === true);

const listOf = (statement: Statement): readonly Statement[] =>
  isBlock(statement) ? statement.statements : [statement];

function exitsOnEveryPath(statements: readonly Statement[]): boolean {
  return statements.some((statement) => {
    if (isReturnStatement(statement) || isThrowStatement(statement)) return true;
    if (isDiscard(statement)) return true;
    if (isBlock(statement)) return exitsOnEveryPath(statement.statements);
    if (isIfStatement(statement)) {
      return (
        statement.elseStatement !== undefined &&
        exitsOnEveryPath(listOf(statement.thenStatement)) &&
        exitsOnEveryPath(listOf(statement.elseStatement))
      );
    }
    if (isSwitchStatement(statement)) {
      const clauses = statement.caseBlock.clauses;
      return (
        clauses.some(isDefaultClause) &&
        clauses.every(
          (clause, i) =>
            exitsOnEveryPath(clause.statements) ||
            (clause.statements.length === 0 && i < clauses.length - 1),
        )
      );
    }
    return false;
  });
}

export function isDiscardEndedBody(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  while (node !== undefined && !isFunctionLike(node)) node = node.parent;
  if (node === undefined || !('body' in node) || node.body === undefined) return false;
  if (!isBlock(node.body) || !holdsDiscard(node.body)) return false;
  return exitsOnEveryPath(node.body.statements);
}
