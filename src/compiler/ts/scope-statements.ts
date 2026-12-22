import { isBlock, isCaseBlock } from 'typescript/ast/is';
import type { Node, Statement } from 'typescript/ast';

export function blockStatements(scope: Node): readonly Statement[] {
  if (isBlock(scope)) return scope.statements;
  return isCaseBlock(scope) ? scope.clauses.flatMap((clause) => [...clause.statements]) : [];
}
