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
const LOGICAL = '__shortCircuit';
const AHEAD = '__beforeChoice';
const WALKS = '__walks';
const METHOD = '__walkedByMethod';
const LATE = '__runsLate';
const IN_ARM = '__runsInItsArm';

const MARKS = [
  INTO,
  UNIT,
  LANES,
  FIRST,
  HELD,
  LIVE,
  ABSENT,
  CHOICE,
  LOGICAL,
  AHEAD,
  WALKS,
  METHOD,
  LATE,
  IN_ARM,
  COPIED,
] as const;

type LateKind = 'instead of the argument' | 'for no argument';

export interface MethodWalk {
  readonly shown: string;
  readonly captured: number;
  readonly span: Stmt['span'];
}

interface Marks {
  [INTO]?: string;
  [UNIT]?: string;
  [LANES]?: string;
  [HELD]?: true;
  [LIVE]?: true;
  [ABSENT]?: Expr;
  [CHOICE]?: true;
  [LOGICAL]?: true;
  [AHEAD]?: true;
  [WALKS]?: Expr;
  [METHOD]?: MethodWalk;
  [LATE]?: LateKind;
  [IN_ARM]?: true;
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
export const isShortCircuit = (s: Stmt): boolean => marks(s)[LOGICAL] === true;
export const isBeforeChoice = (s: Stmt): boolean => marks(s)[AHEAD] === true;
export const listWalkedBy = (loop: Stmt): Expr | undefined => marks(loop)[WALKS];
export const methodWalking = (loop: Stmt): MethodWalk | undefined => marks(loop)[METHOD];
export const isLateDefault = (e: Expr): boolean => marks(e)[LATE] !== undefined;
export const standsForNoArgument = (e: Expr): boolean => marks(e)[LATE] === 'for no argument';
export const staysInItsArm = (s: Stmt): boolean => marks(s)[IN_ARM] === true;
export const runsFirst = (e: Expr): readonly string[] => marks(e)[FIRST] ?? [];

export function asOneUnit(moved: readonly Stmt[], owners: readonly Stmt[]): Stmt[] {
  const all = [...moved, ...owners];
  const first = moved.map(movedTempOf).find((name) => name !== undefined);
  if (first !== undefined) for (const s of all) marks(s)[UNIT] ??= first;
  return all;
}

export function inTheUnitNamed(unit: string, statements: readonly Stmt[]): Stmt[] {
  for (const s of statements) marks(s)[UNIT] = unit;
  return [...statements];
}

export function heldForOrder(statement: Stmt): Stmt {
  marks(statement)[HELD] = true;
  return statement;
}

export function runningInItsArm(statement: Stmt): Stmt {
  marks(statement)[IN_ARM] = true;
  return statement;
}

export function readAtCall(e: Expr): Expr {
  marks(e)[LIVE] = true;
  return e;
}

export function readAsWritten(read: Expr, value: Expr): Expr {
  const { [LIVE]: _, ...rest } = value as Expr & Marks;
  return isReadAtCall(read) ? readAtCall(rest as Expr) : (rest as Expr);
}

export function readOnReceiver(e: Expr, absent: Expr): Expr {
  marks(e)[ABSENT] = absent;
  return e;
}

export function choiceOnReceiver(s: Stmt): Stmt {
  marks(s)[CHOICE] = true;
  return s;
}

export function shortCircuit(s: Stmt): Stmt {
  marks(s)[LOGICAL] = true;
  return s;
}

export function beforeItsChoice(s: Stmt): Stmt {
  marks(s)[AHEAD] = true;
  return s;
}

export function afterTheArguments(e: Expr): Expr {
  marks(e)[LATE] = 'instead of the argument';
  return e;
}

export function forNoArgument(e: Expr): Expr {
  const own = { ...e };
  marks(own)[LATE] = 'for no argument';
  return own;
}

export function walking<S extends Stmt>(loop: S, list: Expr): S {
  marks(loop)[WALKS] = list;
  return loop;
}

export function walkingByMethod<S extends Stmt>(loop: S, list: Expr, by: MethodWalk): S {
  marks(loop)[METHOD] = by;
  return walking(loop, list);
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

export function runningBefore(e: Expr, names: readonly string[]): Expr {
  const { [FIRST]: _, ...own } = e as Expr & Marks;
  if (names.length > 0) marks(own as Expr)[FIRST] = names;
  return own as Expr;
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
    for (const mark of MARKS) delete marks(node)[mark];
  };
  for (const f of funcs)
    for (const s of f.body) {
      eachStmt(s, strip);
      eachStmtExpr(s, (e) => eachExpr(e, strip));
    }
}
