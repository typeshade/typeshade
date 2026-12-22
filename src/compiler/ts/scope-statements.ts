import ts from 'typescript';

export function blockStatements(scope: ts.Node): readonly ts.Statement[] {
  if (ts.isBlock(scope)) return scope.statements;
  return ts.isCaseBlock(scope) ? scope.clauses.flatMap((clause) => [...clause.statements]) : [];
}
