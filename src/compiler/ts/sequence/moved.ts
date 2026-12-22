import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';

const INTO = '__movedInto';
const UNIT = '__movedUnit';
const FIRST = '__runsFirst';
const LANES = '__lanesOf';

interface Marks {
  [INTO]?: string;
  [UNIT]?: string;
  [LANES]?: string;
  [FIRST]?: readonly string[];
}

const marks = (node: Stmt | Expr): Marks => node as Marks;

export function movedInto(temp: string, statement: Stmt): Stmt {
  marks(statement)[INTO] = temp;
  return statement;
}

export const movedTempOf = (s: Stmt): string | undefined => marks(s)[INTO];
export const unitOf = (s: Stmt): string | undefined => marks(s)[UNIT];
export const lanesOf = (s: Stmt): string | undefined => marks(s)[LANES];
export const runsFirst = (e: Expr): readonly string[] => marks(e)[FIRST] ?? [];

export function asOneUnit(moved: readonly Stmt[], owners: readonly Stmt[]): Stmt[] {
  const all = [...moved, ...owners];
  const first = moved.map(movedTempOf).find((name) => name !== undefined);
  if (first !== undefined) for (const s of all) marks(s)[UNIT] ??= first;
  return all;
}

export function inTheUnitOf(original: Stmt, statement: Stmt): Stmt {
  const { [INTO]: into, [UNIT]: unit } = marks(original);
  if (into !== undefined) marks(statement)[INTO] = into;
  if (unit !== undefined) marks(statement)[UNIT] = unit;
  return statement;
}

export function writesLanesOf(snapshot: string, statements: readonly Stmt[]): void {
  for (const s of statements) marks(s)[LANES] = snapshot;
}

export function runningFirst(e: Expr, temps: readonly Expr[]): Expr {
  const names = temps.flatMap((t) => (t.op === 'varref' ? [t.name] : []));
  if (names.length > 0) marks(e)[FIRST] = [...names, ...runsFirst(e)];
  return e;
}

function eachStmt(s: Stmt, visit: (s: Stmt) => void): void {
  visit(s);
  eachStmtExpr(
    s,
    () => {},
    (b) => eachStmt(b, visit),
  );
}

export function holdsUnit(s: Stmt): boolean {
  let found = false;
  eachStmt(s, (b) => {
    if (b !== s && unitOf(b) !== undefined) found = true;
  });
  return found;
}

export const runWithNext = (s: Stmt, next: Stmt): boolean =>
  (unitOf(s) !== undefined && unitOf(s) === unitOf(next)) ||
  (lanesOf(s) !== undefined && lanesOf(s) === lanesOf(next));

export function stripMoved(funcs: readonly FuncDecl[]): void {
  const strip = (node: Stmt | Expr): void => {
    for (const mark of [INTO, UNIT, LANES, FIRST] as const) delete marks(node)[mark];
  };
  for (const f of funcs)
    for (const s of f.body) {
      eachStmt(s, strip);
      eachStmtExpr(s, (e) => eachExpr(e, strip));
    }
}
