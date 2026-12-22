// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { bare, writeTargets } from './places.js';

const holdsBreak = (n: ts.Node): boolean =>
  ts.isBreakStatement(n) || ts.forEachChild(n, holdsBreak) === true;

const flat = (statements: readonly ts.Statement[]): readonly ts.Statement[] =>
  statements.flatMap((s) => (ts.isBlock(s) ? flat(s.statements) : [s]));

const everyClauseAssigns = (st: ts.SwitchStatement, targets: ReadonlySet<ts.Node>): boolean => {
  const { clauses } = st.caseBlock;
  return (
    clauses.some(ts.isDefaultClause) &&
    clauses.every((_, i) => {
      const run = clauses.slice(i).flatMap((c) => flat(c.statements));
      const at = run.findIndex((s) => alwaysAssigns(s, targets) || holdsBreak(s));
      return at >= 0 && !holdsBreak(run[at]!);
    })
  );
};

const LEAVES = new Set([
  ts.SyntaxKind.ReturnStatement,
  ts.SyntaxKind.BreakStatement,
  ts.SyntaxKind.ContinueStatement,
]);

function alwaysAssigns(st: ts.Statement, targets: ReadonlySet<ts.Node>): boolean {
  if (LEAVES.has(st.kind)) return true;
  if (ts.isBlock(st)) return st.statements.some((s) => alwaysAssigns(s, targets));
  if (ts.isIfStatement(st))
    return (
      st.elseStatement !== undefined &&
      alwaysAssigns(st.thenStatement, targets) &&
      alwaysAssigns(st.elseStatement, targets)
    );
  if (ts.isSwitchStatement(st)) return everyClauseAssigns(st, targets);
  if (!ts.isExpressionStatement(st)) return false;
  const e = bare(st.expression);
  return (
    ts.isBinaryExpression(e) &&
    e.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    writeTargets(e).some((t) => targets.has(bare(t)))
  );
}

export function assignedBefore(
  read: ts.Node,
  targets: ReadonlySet<ts.Node>,
  body: ts.Node,
): boolean {
  if (targets.size === 0) return false;
  for (let at = read; at !== body && at.parent !== undefined; at = at.parent) {
    if (ts.isFunctionDeclaration(at)) return false;
    const holder = at.parent;
    if (!ts.isBlock(holder) && !ts.isCaseClause(holder) && !ts.isDefaultClause(holder)) continue;
    const upTo = holder.statements.indexOf(at as ts.Statement);
    if (holder.statements.slice(0, Math.max(upTo, 0)).some((s) => alwaysAssigns(s, targets)))
      return true;
  }
  return false;
}
