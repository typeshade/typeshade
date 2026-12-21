// Implements: Rule 7.3 (docs/language-design.md; traced in reqs/).

import { ts } from './api/index.js';

export function endIsReachable(statements: readonly ts.Statement[]): boolean {
  return statements.every(completes);
}

function completes(s: ts.Statement): boolean {
  if (
    ts.isBreakStatement(s) ||
    ts.isContinueStatement(s) ||
    ts.isReturnStatement(s) ||
    ts.isThrowStatement(s)
  ) {
    return false;
  }
  if (ts.isBlock(s)) return endIsReachable(s.statements);
  if (ts.isIfStatement(s)) {
    const thenCompletes = completes(s.thenStatement);
    const elseCompletes = s.elseStatement === undefined || completes(s.elseStatement);
    if (s.expression.kind === ts.SyntaxKind.TrueKeyword) return thenCompletes;
    if (s.expression.kind === ts.SyntaxKind.FalseKeyword) return elseCompletes;
    return thenCompletes || elseCompletes;
  }
  if (ts.isWhileStatement(s) || ts.isForStatement(s)) {
    const cond = ts.isWhileStatement(s) ? s.expression : s.condition;
    return !alwaysTrue(cond) || breaksOut(s.statement, labelOf(s));
  }
  if (ts.isDoStatement(s)) {
    const reachesCondition = completes(s.statement) || continuesIn(s.statement, labelOf(s));
    return (reachesCondition && !alwaysTrue(s.expression)) || breaksOut(s.statement, labelOf(s));
  }
  if (ts.isSwitchStatement(s)) {
    const clauses = s.caseBlock.clauses;
    const last = clauses[clauses.length - 1];
    return (
      !clauses.some(ts.isDefaultClause) ||
      last === undefined ||
      endIsReachable(last.statements) ||
      clauses.some((c) => c.statements.some((t) => breaksOut(t, labelOf(s))))
    );
  }
  if (ts.isLabeledStatement(s)) {
    return completes(s.statement) || breaksOut(s.statement, s.label.text);
  }
  if (ts.isTryStatement(s)) {
    const bodyCompletes =
      completes(s.tryBlock) || (s.catchClause !== undefined && completes(s.catchClause.block));
    return bodyCompletes && (s.finallyBlock === undefined || completes(s.finallyBlock));
  }
  return true;
}

const alwaysTrue = (cond: ts.Expression | undefined): boolean =>
  cond === undefined || cond.kind === ts.SyntaxKind.TrueKeyword;

const labelOf = (s: ts.Statement): string | undefined =>
  ts.isLabeledStatement(s.parent) ? s.parent.label.text : undefined;

const isLoop = (n: ts.Node): boolean =>
  ts.isIterationStatement(n, /* lookInLabeledStatements */ false);

function breaksOut(body: ts.Node, label: string | undefined): boolean {
  const visit = (n: ts.Node): boolean => {
    if (ts.isBreakStatement(n)) {
      return n.label === undefined ? true : n.label.text === label;
    }
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) return false;
    if (isLoop(n) || ts.isSwitchStatement(n)) return label !== undefined && labelledBreakIn(n);
    return ts.forEachChild(n, visit) ?? false;
  };
  const labelledBreakIn = (n: ts.Node): boolean => {
    if (ts.isBreakStatement(n)) return n.label !== undefined && n.label.text === label;
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) return false;
    return ts.forEachChild(n, labelledBreakIn) ?? false;
  };
  return visit(body);
}

function continuesIn(body: ts.Node, label: string | undefined): boolean {
  const visit = (n: ts.Node): boolean => {
    if (ts.isContinueStatement(n)) {
      return n.label === undefined ? true : n.label.text === label;
    }
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) return false;
    if (isLoop(n)) return label !== undefined && labelledContinueIn(n);
    return ts.forEachChild(n, visit) ?? false;
  };
  const labelledContinueIn = (n: ts.Node): boolean => {
    if (ts.isContinueStatement(n)) return n.label !== undefined && n.label.text === label;
    if (ts.isFunctionLike(n) || ts.isClassLike(n)) return false;
    return ts.forEachChild(n, labelledContinueIn) ?? false;
  };
  return visit(body);
}

export function fallsIntoABody(clauses: readonly ts.CaseOrDefaultClause[], index: number): boolean {
  const clause = clauses[index];
  if (clause === undefined || clause.statements.length === 0) return false;
  if (!clauses.slice(index + 1).some((c) => c.statements.length > 0)) return false;
  return endIsReachable(clause.statements);
}
