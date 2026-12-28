import type { Expr, FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../core/ir/visit.js';
import { COPIED } from '../copied-value.js';

const INTO = '__movedInto';
const UNIT = '__movedUnit';
const FIRST = '__runsFirst';
const LANES = '__lanesOf';
const HELD = '__heldForOrder';
const LIVE = '__readAtCall';
const ABSENT = '__absentReceiver';
const CHOICE = '__onReceiver';
const WALKS = '__walks';
const RUNS_LATE = '__runsLate';
const WORKS_ON = '__worksOn';

interface Marks {
  [INTO]?: string;
  [UNIT]?: string;
  [LANES]?: string;
  [HELD]?: true;
  [LIVE]?: true;
  [ABSENT]?: Expr;
  [CHOICE]?: true;
  [RUNS_LATE]?: true;
  [WALKS]?: true;
  [WORKS_ON]?: Expr;
  [COPIED]?: true;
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
export const isHeld = (s: Stmt): boolean => marks(s)[HELD] === true;
export const isReadAtCall = (e: Expr): boolean => marks(e)[LIVE] === true;
export const absentOfReceiver = (e: Expr): Expr | undefined => marks(e)[ABSENT];
export const choosesOnReceiver = (s: Stmt): boolean => marks(s)[CHOICE] === true;
export function listWalkedBy(s: Stmt): Expr | undefined {
  if (marks(s)[WALKS] !== true || s.s !== 'for') return undefined;
  const [first] = s.body;
  const read = first?.s === 'let' ? first.expr : first?.s === 'var' ? first.init : undefined;
  return read?.op === 'index' ? read.base : undefined;
}
export const isLateDefault = (e: Expr): boolean => marks(e)[RUNS_LATE] === true;

export function afterTheArguments(e: Expr): Expr {
  marks(e)[RUNS_LATE] = true;
  return e;
}

export const objectWorkedOn = (e: Expr): Expr | undefined => marks(e)[WORKS_ON];

export function walking<S extends Stmt>(loop: S): S {
  marks(loop)[WALKS] = true;
  return loop;
}

export function workingOn(call: Expr, object: Expr): Expr {
  marks(call)[WORKS_ON] = object;
  return call;
}

export const runsFirst = (e: Expr): readonly string[] => marks(e)[FIRST] ?? [];

export function asOneUnit(moved: readonly Stmt[], owners: readonly Stmt[]): Stmt[] {
  const all = [...moved, ...owners];
  const first = moved.map(movedTempOf).find((name) => name !== undefined);
  if (first !== undefined) for (const s of all) marks(s)[UNIT] ??= first;
  return all;
}

export function inOneUnit(owner: Stmt, moved: readonly Stmt[], rewritten: Stmt): Stmt[] {
  const unit = unitOf(owner) ?? moved.map(movedTempOf).find((name) => name !== undefined);
  const all = [...moved, rewritten];
  if (unit !== undefined) for (const s of all) marks(s)[UNIT] = unit;
  return all;
}

export function heldForOrder(statement: Stmt): Stmt {
  marks(statement)[HELD] = true;
  return statement;
}

export function readAtCall(e: Expr): Expr {
  marks(e)[LIVE] = true;
  return e;
}

export function readOnReceiver(e: Expr, absent: Expr): Expr {
  marks(e)[ABSENT] = absent;
  return e;
}

export function choiceOnReceiver(s: Stmt): Stmt {
  marks(s)[CHOICE] = true;
  return s;
}

export function besideInUnit(original: Stmt, statement: Stmt): Stmt {
  const unit = unitOf(original);
  if (unit === undefined) return statement;
  const copy = { ...statement };
  marks(copy)[UNIT] = unit;
  return copy;
}

export function inTheUnitOf(original: Stmt, statement: Stmt): Stmt {
  const { [INTO]: into, [UNIT]: unit } = marks(original);
  if (into !== undefined) marks(statement)[INTO] = into;
  if (unit !== undefined) marks(statement)[UNIT] = unit;
  return statement;
}

export function renameTemps(
  node: Stmt | Expr,
  renamed: (temp: string) => string | undefined,
): void {
  const { [INTO]: into, [UNIT]: unit, [FIRST]: first } = marks(node);
  if (into !== undefined) marks(node)[INTO] = renamed(into) ?? into;
  if (unit !== undefined) marks(node)[UNIT] = renamed(unit) ?? unit;
  if (first !== undefined) marks(node)[FIRST] = first.map((name) => renamed(name) ?? name);
}

export function withRenamedTemps<N extends Stmt | Expr>(
  node: N,
  renamed: ReadonlyMap<string, string>,
): N {
  const { [INTO]: into, [UNIT]: unit, [FIRST]: first = [] } = marks(node);
  if (![into, unit, ...first].some((name) => name !== undefined && renamed.has(name))) return node;
  const copy = { ...node };
  renameTemps(copy, (name) => renamed.get(name));
  return copy;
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
    if (marks(node)[INTO] !== undefined && marks(node)[UNIT] === undefined)
      throw new Error(`"${marks(node)[INTO]}" was moved out of its statement and has no place.`);
    for (const mark of [
      INTO,
      UNIT,
      LANES,
      FIRST,
      HELD,
      LIVE,
      ABSENT,
      CHOICE,
      RUNS_LATE,
      WALKS,
      WORKS_ON,
      COPIED,
    ] as const)
      delete marks(node)[mark];
  };
  for (const f of funcs)
    for (const s of f.body) {
      eachStmt(s, strip);
      eachStmtExpr(s, (e) => eachExpr(e, strip));
    }
}
