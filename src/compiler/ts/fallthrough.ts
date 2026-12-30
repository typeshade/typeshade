// Implements: Rule 7.3 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { CaseOrDefaultClause, Expression, Node, Statement } from 'typescript/ast';
import {
  isBlock,
  isBreakStatement,
  isClassLikeDeclaration,
  isContinueStatement,
  isDefaultClause,
  isDoStatement,
  isForStatement,
  isFunctionLike,
  isIfStatement,
  isIterationStatement,
  isLabeledStatement,
  isReturnStatement,
  isSwitchStatement,
  isThrowStatement,
  isTryStatement,
  isWhileStatement,
} from 'typescript/ast/is';

export function endIsReachable(statements: readonly Statement[]): boolean {
  return statements.every(completes);
}

function completes(s: Statement): boolean {
  if (
    isBreakStatement(s) ||
    isContinueStatement(s) ||
    isReturnStatement(s) ||
    isThrowStatement(s)
  ) {
    return false;
  }
  if (isBlock(s)) return endIsReachable(s.statements);
  if (isIfStatement(s)) {
    const thenCompletes = completes(s.thenStatement);
    const elseCompletes = s.elseStatement === undefined || completes(s.elseStatement);
    if (s.expression.kind === SyntaxKind.TrueKeyword) return thenCompletes;
    if (s.expression.kind === SyntaxKind.FalseKeyword) return elseCompletes;
    return thenCompletes || elseCompletes;
  }
  if (isWhileStatement(s) || isForStatement(s)) {
    const cond = isWhileStatement(s) ? s.expression : s.condition;
    return !alwaysTrue(cond) || breaksOut(s.statement, labelOf(s));
  }
  if (isDoStatement(s)) {
    const reachesCondition = completes(s.statement) || continuesIn(s.statement, labelOf(s));
    return (reachesCondition && !alwaysTrue(s.expression)) || breaksOut(s.statement, labelOf(s));
  }
  if (isSwitchStatement(s)) {
    const clauses = s.caseBlock.clauses;
    const last = clauses[clauses.length - 1];
    return (
      !clauses.some(isDefaultClause) ||
      last === undefined ||
      endIsReachable(last.statements) ||
      clauses.some((c) => c.statements.some((t) => breaksOut(t, labelOf(s))))
    );
  }
  if (isLabeledStatement(s)) {
    return completes(s.statement) || breaksOut(s.statement, s.label.text);
  }
  if (isTryStatement(s)) {
    const bodyCompletes =
      completes(s.tryBlock) || (s.catchClause !== undefined && completes(s.catchClause.block));
    return bodyCompletes && (s.finallyBlock === undefined || completes(s.finallyBlock));
  }
  return true;
}

const alwaysTrue = (cond: Expression | undefined): boolean =>
  cond === undefined || cond.kind === SyntaxKind.TrueKeyword;

const labelOf = (s: Statement): string | undefined =>
  isLabeledStatement(s.parent) ? s.parent.label.text : undefined;

const isLoop = (n: Node): boolean => isIterationStatement(n, /* lookInLabeledStatements */ false);

export function breaksOut(body: Node, label: string | undefined): boolean {
  const visit = (n: Node): boolean => {
    if (isBreakStatement(n)) {
      return n.label === undefined ? true : n.label.text === label;
    }
    if (isFunctionLike(n) || isClassLikeDeclaration(n)) return false;
    if (isLoop(n) || isSwitchStatement(n)) return label !== undefined && labelledBreakIn(n);
    return n.forEachChild(visit) ?? false;
  };
  const labelledBreakIn = (n: Node): boolean => {
    if (isBreakStatement(n)) return n.label !== undefined && n.label.text === label;
    if (isFunctionLike(n) || isClassLikeDeclaration(n)) return false;
    return n.forEachChild(labelledBreakIn) ?? false;
  };
  return visit(body);
}

export function continuesIn(body: Node, label: string | undefined): boolean {
  const visit = (n: Node): boolean => {
    if (isContinueStatement(n)) {
      return n.label === undefined ? true : n.label.text === label;
    }
    if (isFunctionLike(n) || isClassLikeDeclaration(n)) return false;
    if (isLoop(n)) return label !== undefined && labelledContinueIn(n);
    return n.forEachChild(visit) ?? false;
  };
  const labelledContinueIn = (n: Node): boolean => {
    if (isContinueStatement(n)) return n.label !== undefined && n.label.text === label;
    if (isFunctionLike(n) || isClassLikeDeclaration(n)) return false;
    return n.forEachChild(labelledContinueIn) ?? false;
  };
  return visit(body);
}

export function fallsIntoABody(clauses: readonly CaseOrDefaultClause[], index: number): boolean {
  const clause = clauses[index];
  if (clause === undefined || clause.statements.length === 0) return false;
  if (!clauses.slice(index + 1).some((c) => c.statements.length > 0)) return false;
  return endIsReachable(clause.statements);
}
