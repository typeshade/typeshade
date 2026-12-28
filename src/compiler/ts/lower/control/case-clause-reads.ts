// Implements: Rule 8.17, Rule 12.6 (docs/language-design.md; traced in reqs/).

import { NodeFlags } from 'typescript/ast';
import type {
  CaseOrDefaultClause,
  Identifier,
  Node,
  SourceFile,
  SwitchStatement,
} from 'typescript/ast';
import {
  isArrayBindingPattern,
  isBindingElement,
  isBreakOrContinueStatement,
  isCaseClause,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isLabeledStatement,
  isModuleDeclaration,
  isObjectBindingPattern,
  isPropertyAccessExpression,
  isShorthandPropertyAssignment,
  isTypeNode,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { declarationNamed, declarationOf } from '../closures.js';
import { pushDiag } from '../push-diag.js';

type Clause = CaseOrDefaultClause;

interface ClauseBinding {
  readonly name: string;
  readonly clause: Clause;
  readonly end: number;
}

export function refuseReadsAcrossClauses(
  node: SwitchStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const clauses = node.caseBlock.clauses;
  const reads = readsOfHoistedFunctions(clauses);
  const takesAnOuterValue = (name: string): boolean =>
    scope.resolve(name) !== undefined ||
    scope.resolveCallee(name) !== undefined ||
    holdsMembers(declarationNamed(name, node));
  const hidesAnOuterName = (name: string): boolean => declarationNamed(name, node) !== undefined;
  for (const clause of clauses) {
    const visit = (at: Node, runsLater: boolean): void => {
      if (isTypeNode(at) || isHoistedToTheCaseBlock(at, clauses)) return;
      if (isIdentifier(at) && isRead(at)) {
        const message =
          refusalOf(at, clause, clauses, reads, hidesAnOuterName) ??
          (runsLater ? undefined : earlyReadRefusalOf(at, clause, clauses, takesAnOuterValue));
        if (message !== undefined)
          pushDiag(diagnostics, sourceFile, at, message, TS_CODES.UNKNOWN_NAME);
      }
      at.forEachChild((child) => visit(child, runsLater || isFunctionLike(at)));
    };
    if (isCaseClause(clause)) visit(clause.expression, false);
    for (const statement of clause.statements) visit(statement, false);
  }
}

const holdsMembers = (declared: Node | undefined): boolean =>
  declared !== undefined &&
  (isClassDeclaration(declared) || isEnumDeclaration(declared) || isModuleDeclaration(declared));

function earlyReadRefusalOf(
  id: Identifier,
  clause: Clause,
  clauses: readonly Clause[],
  takesAnOuterValue: (name: string) => boolean,
): string | undefined {
  const binding = clauseBindingOf(id, declarationOf(id), clauses);
  if (binding === undefined || binding.end <= id.getStart() || !takesAnOuterValue(id.text))
    return undefined;
  return binding.clause === clause ? earlySentence(id.text) : hidingSentence(id.text);
}

function refusalOf(
  id: Identifier,
  clause: Clause,
  clauses: readonly Clause[],
  reads: ReadonlyMap<Node, readonly ClauseBinding[]>,
  hidesAnOuterName: (name: string) => boolean,
): string | undefined {
  const declared = declarationOf(id);
  const binding = clauseBindingOf(id, declared, clauses);
  if (binding !== undefined)
    return binding.clause !== clause && binding.end <= id.getStart()
      ? (hidesAnOuterName(binding.name) ? hidingSentence : readSentence)(binding.name)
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

function hidingSentence(name: string): string {
  return (
    `"${name}" is declared in another clause of this switch, and that declaration hides the ` +
    `outer "${name}" in every clause. TypeScript runs one clause, so "${name}" is not there when ` +
    `this clause reads it, and TypeScript throws. Give one of the two another name.`
  );
}

function earlySentence(name: string): string {
  return (
    `"${name}" is read before its declaration, which hides the outer "${name}" in the whole ` +
    `switch, so TypeScript throws here. Give one of the two another name, or move the ` +
    `declaration above this line.`
  );
}

function callSentence(fn: string, name: string): string {
  return (
    `"${fn}" reads "${name}", which is declared in another clause of this switch. TypeScript ` +
    `runs one clause, so "${name}" is not there when this clause uses "${fn}", and TypeScript ` +
    `throws. Call "${fn}" in the clause that declares "${name}".`
  );
}

function readsOfHoistedFunctions(clauses: readonly Clause[]): Map<Node, ClauseBinding[]> {
  const hoisted: Node[] = clauses.flatMap((c) =>
    c.statements.filter((st) => isHoistedToTheCaseBlock(st, clauses)),
  );
  const reads = new Map<Node, ClauseBinding[]>();
  const calls = new Map<Node, Node[]>();
  for (const fn of hoisted) {
    const own: ClauseBinding[] = [];
    const called: Node[] = [];
    const visit = (at: Node): void => {
      if (isTypeNode(at)) return;
      if (isIdentifier(at) && isRead(at)) {
        const declared = declarationOf(at);
        const binding = clauseBindingOf(at, declared, clauses);
        if (binding !== undefined) own.push(binding);
        else if (declared !== undefined && hoisted.includes(declared)) called.push(declared);
      }
      at.forEachChild(visit);
    };
    fn.forEachChild(visit);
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
  id: Identifier,
  declared: Node | undefined,
  clauses: readonly Clause[],
): ClauseBinding | undefined {
  let at = declared;
  while (
    at !== undefined &&
    (isBindingElement(at) || isObjectBindingPattern(at) || isArrayBindingPattern(at))
  )
    at = at.parent;
  if (at === undefined || !isVariableDeclaration(at)) return undefined;
  const list = at.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.BlockScoped) === 0)
    return undefined;
  const statement = list.parent;
  if (!isVariableStatement(statement)) return undefined;
  const clause = clauses.find((c) => c === statement.parent);
  return clause === undefined ? undefined : { name: id.text, clause, end: at.getEnd() };
}

function isHoistedToTheCaseBlock(at: Node, clauses: readonly Clause[]): boolean {
  return isFunctionDeclaration(at) && (clauses as readonly Node[]).includes(at.parent);
}

function isRead(id: Identifier): boolean {
  const p = id.parent;
  if (isShorthandPropertyAssignment(p)) return true;
  if (isPropertyAccessExpression(p)) return p.expression === id;
  if (isBindingElement(p)) return p.initializer === id;
  if (isBreakOrContinueStatement(p) || isLabeledStatement(p)) return false;
  if ('name' in p && p.name === id) return false;
  return true;
}
