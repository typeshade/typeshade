// Implements: Rule 8.17, Rule 12.6 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { declarationOf } from '../closures.js';
import { pushDiag } from '../push-diag.js';

type Clause = ts.CaseOrDefaultClause;

interface ClauseBinding {
  readonly name: string;
  readonly clause: Clause;
  readonly end: number;
}

export function refuseReadsAcrossClauses(
  node: ts.SwitchStatement,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const clauses = node.caseBlock.clauses;
  const reads = readsOfHoistedFunctions(clauses);
  for (const clause of clauses) {
    const visit = (at: ts.Node): void => {
      if (ts.isTypeNode(at) || isHoistedToTheCaseBlock(at)) return;
      if (ts.isIdentifier(at) && isRead(at)) {
        const message = refusalOf(at, clause, clauses, reads);
        if (message !== undefined)
          pushDiag(diagnostics, sourceFile, at, message, TS_CODES.UNKNOWN_NAME);
      }
      ts.forEachChild(at, visit);
    };
    if (ts.isCaseClause(clause)) visit(clause.expression);
    for (const statement of clause.statements) visit(statement);
  }
}

function refusalOf(
  id: ts.Identifier,
  clause: Clause,
  clauses: readonly Clause[],
  reads: ReadonlyMap<ts.Node, readonly ClauseBinding[]>,
): string | undefined {
  const declared = declarationOf(id);
  const binding = clauseBindingOf(id, declared, clauses);
  if (binding !== undefined)
    return binding.clause !== clause && binding.end <= id.getStart()
      ? readSentence(binding.name)
      : undefined;
  const elsewhere =
    declared && reads.get(declared)?.find((b) => b.clause !== clause && b.end <= id.getStart());
  return elsewhere ? callSentence(id.text, elsewhere.name) : undefined;
}

function readSentence(name: string): string {
  return (
    `"${name}" is declared in another clause of this switch. TypeScript runs one clause, so ` +
    `"${name}" is not there when this clause reads it, and TypeScript throws. Declare "${name}" ` +
    `in this clause, or above the switch.`
  );
}

function callSentence(fn: string, name: string): string {
  return (
    `"${fn}" reads "${name}", which is declared in another clause of this switch. TypeScript ` +
    `runs one clause, so "${name}" is not there when this clause calls "${fn}", and TypeScript ` +
    `throws. Call "${fn}" in the clause that declares "${name}".`
  );
}

function readsOfHoistedFunctions(clauses: readonly Clause[]): Map<ts.Node, ClauseBinding[]> {
  const hoisted: ts.Node[] = clauses.flatMap((c) => c.statements.filter(isHoistedToTheCaseBlock));
  const reads = new Map<ts.Node, ClauseBinding[]>();
  const calls = new Map<ts.Node, ts.Node[]>();
  for (const fn of hoisted) {
    const own: ClauseBinding[] = [];
    const called: ts.Node[] = [];
    const visit = (at: ts.Node): void => {
      if (ts.isTypeNode(at)) return;
      if (ts.isIdentifier(at) && isRead(at)) {
        const declared = declarationOf(at);
        const binding = clauseBindingOf(at, declared, clauses);
        if (binding !== undefined) own.push(binding);
        else if (declared !== undefined && hoisted.includes(declared)) called.push(declared);
      }
      ts.forEachChild(at, visit);
    };
    ts.forEachChild(fn, visit);
    reads.set(fn, own);
    calls.set(fn, called);
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [fn, callees] of calls) {
      const own = reads.get(fn)!;
      for (const b of callees.flatMap((c) => reads.get(c)!)) {
        if (own.some((o) => o.name === b.name && o.clause === b.clause)) continue;
        own.push(b);
        grew = true;
      }
    }
  }
  return reads;
}

function clauseBindingOf(
  id: ts.Identifier,
  declared: ts.Node | undefined,
  clauses: readonly Clause[],
): ClauseBinding | undefined {
  let at = declared;
  while (
    at !== undefined &&
    (ts.isBindingElement(at) || ts.isObjectBindingPattern(at) || ts.isArrayBindingPattern(at))
  )
    at = at.parent;
  if (at === undefined || !ts.isVariableDeclaration(at)) return undefined;
  const list = at.parent;
  if (!ts.isVariableDeclarationList(list) || (list.flags & ts.NodeFlags.BlockScoped) === 0)
    return undefined;
  const statement = list.parent;
  if (!ts.isVariableStatement(statement)) return undefined;
  const clause = clauses.find((c) => c === statement.parent);
  return clause === undefined ? undefined : { name: id.text, clause, end: at.getEnd() };
}

function isHoistedToTheCaseBlock(at: ts.Node): at is ts.FunctionDeclaration {
  return ts.isFunctionDeclaration(at) && ts.isCaseOrDefaultClause(at.parent);
}

function isRead(id: ts.Identifier): boolean {
  const p = id.parent;
  if (ts.isShorthandPropertyAssignment(p)) return true;
  if (ts.isPropertyAccessExpression(p)) return p.expression === id;
  if (ts.isBindingElement(p)) return p.initializer === id;
  if (ts.isBreakOrContinueStatement(p) || ts.isLabeledStatement(p)) return false;
  if ('name' in p && p.name === id) return false;
  if (ts.isPropertyAssignment(p)) return p.initializer === id;
  return true;
}
