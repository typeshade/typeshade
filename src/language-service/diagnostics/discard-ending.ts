import { ts } from '../../compiler/ts/api/index.js';
import { nodeAtPosition } from '../positions.js';
import type { DiagnosticFilterContext } from './types.js';

const isDiscard = (statement: ts.Statement): boolean =>
  ts.isExpressionStatement(statement) &&
  ts.isIdentifier(statement.expression) &&
  statement.expression.text === 'discard';

const holdsDiscard = (node: ts.Node): boolean =>
  (ts.isStatement(node) && isDiscard(node)) ||
  (!ts.isFunctionLike(node) && ts.forEachChild(node, (c) => holdsDiscard(c) || undefined) === true);

const listOf = (statement: ts.Statement): readonly ts.Statement[] =>
  ts.isBlock(statement) ? statement.statements : [statement];

function exitsOnEveryPath(statements: readonly ts.Statement[]): boolean {
  return statements.some((statement) => {
    if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true;
    if (isDiscard(statement)) return true;
    if (ts.isBlock(statement)) return exitsOnEveryPath(statement.statements);
    if (ts.isIfStatement(statement)) {
      return (
        statement.elseStatement !== undefined &&
        exitsOnEveryPath(listOf(statement.thenStatement)) &&
        exitsOnEveryPath(listOf(statement.elseStatement))
      );
    }
    if (ts.isSwitchStatement(statement)) {
      const clauses = statement.caseBlock.clauses;
      return (
        clauses.some(ts.isDefaultClause) &&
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
  diagnostic: ts.Diagnostic,
): boolean {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  while (node !== undefined && !ts.isFunctionLike(node)) node = node.parent;
  if (node === undefined || !('body' in node) || node.body === undefined) return false;
  if (!ts.isBlock(node.body) || !holdsDiscard(node.body)) return false;
  return exitsOnEveryPath(node.body.statements);
}
