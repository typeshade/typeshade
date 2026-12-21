// Implements: Rule 8.17, Rule 12.6 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { declarationOf } from '../closures.js';
import { pushDiag } from '../push-diag.js';

export function refuseReadsAcrossClauses(
  node: ts.SwitchStatement,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const clauses = node.caseBlock.clauses;
  for (const clause of clauses) {
    const visit = (at: ts.Node): void => {
      if (ts.isTypeNode(at)) return;
      if (ts.isIdentifier(at) && isRead(at)) {
        const declared = lexicalClauseOf(declarationOf(at), clauses);
        if (declared !== undefined && declared.clause !== clause && declared.end <= at.getStart())
          pushDiag(diagnostics, sourceFile, at, sentence(at.text), TS_CODES.UNKNOWN_NAME);
      }
      ts.forEachChild(at, visit);
    };
    for (const statement of clause.statements) visit(statement);
  }
}

function sentence(name: string): string {
  return (
    `"${name}" is declared in another clause of this switch. TypeScript runs one clause, so ` +
    `"${name}" is not there when this clause reads it, and TypeScript throws. Declare "${name}" ` +
    `in this clause, or above the switch.`
  );
}

function lexicalClauseOf(
  declared: ts.Node | undefined,
  clauses: readonly ts.CaseOrDefaultClause[],
): { readonly clause: ts.CaseOrDefaultClause; readonly end: number } | undefined {
  let at = declared;
  while (at !== undefined && (ts.isBindingElement(at) || ts.isBindingPattern(at))) at = at.parent;
  if (at === undefined || !ts.isVariableDeclaration(at)) return undefined;
  const list = at.parent;
  if (!ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.BlockScoped) === 0)
    return undefined;
  const statement = list.parent;
  if (!ts.isVariableStatement(statement)) return undefined;
  const clause = clauses.find((c) => c === statement.parent);
  return clause === undefined ? undefined : { clause, end: at.getEnd() };
}

function isRead(id: ts.Identifier): boolean {
  const p = id.parent;
  if (ts.isShorthandPropertyAssignment(p)) return true;
  if (ts.isPropertyAccessExpression(p)) return p.expression === id;
  if (ts.isBindingElement(p)) return p.initializer === id;
  if (ts.isBreakOrContinueStatement(p) || ts.isLabeledStatement(p)) return false;
  if (ts.isDeclaration(p) && (p as ts.NamedDeclaration).name === id) return false;
  if (ts.isPropertyAssignment(p)) return p.initializer === id;
  return true;
}
