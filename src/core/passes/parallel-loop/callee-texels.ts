import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import type { ShaderType } from '../../ir/types.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import { callArgAccess, writesPlace } from '../access.js';
import { isMemoryName } from '../caller-memory.js';
import { collectLocals } from '../opt/expr-utils/statements.js';
import { isName, sameExpr } from './expression-equality.js';
import { rootName } from './statement-walk.js';

type Call = Expr & { op: 'call' };
type Functions = ReadonlyMap<string, FuncDecl>;

export interface TexelAccess {
  readonly place: Expr;
  readonly isStore: boolean;
  readonly coordinate: Expr | undefined;
}

const MEASURES = /^textureDimensions/;
const MOST_ACCESSES = 16;
const MOST_NODES = 256;

function substituted(e: Expr, valueOf: (name: string) => Expr | undefined): Expr | undefined {
  let nodes = 0;
  let isKnown = true;
  const replace = (y: Expr): Expr => {
    nodes += 1;
    if (nodes > MOST_NODES || (y.op === 'call' && y.declRef !== undefined)) isKnown = false;
    if (!isKnown) return y;
    if (!isName(y)) return mapChildren(y, replace);
    const value = valueOf(y.name);
    if (value === undefined) isKnown = false;
    return value ?? y;
  };
  const replaced = replace(e);
  return isKnown ? replaced : undefined;
}

function inParameterNames(f: FuncDecl): (e: Expr) => Expr | undefined {
  const assigned = new Set<string>();
  collectLocals(f.body, assigned);
  const lets = new Map<string, Expr>();
  const visit = (s: Stmt): void => {
    if (s.s === 'let') lets.set(s.name, s.expr);
    if (s.s === 'assign' || s.s === 'assignOp') assigned.add(rootName(s.target) ?? '');
    eachStmtExpr(s, () => {}, visit);
  };
  f.body.forEach(visit);
  const steady = new Map(
    f.params
      .filter((p) => !assigned.has(p.name))
      .map((p): [string, Expr] => [p.name, { op: 'param', type: p.type, name: p.name }]),
  );
  const known = new Map<string, Expr | undefined>(steady);
  const valueOf = (name: string): Expr | undefined => {
    if (known.has(name)) return known.get(name);
    known.set(name, undefined);
    const written = lets.get(name);
    const value = written && substituted(written, valueOf);
    known.set(name, value);
    return value;
  };
  return (e) => substituted(e, valueOf);
}

const everyHandle = (f: FuncDecl, isStore: boolean): TexelAccess[] =>
  f.params
    .filter((p) => isMemoryName(p.type))
    .map((p) => ({
      place: { op: 'param', type: p.type, name: p.name },
      isStore,
      coordinate: undefined,
    }));

function asGiven(callee: FuncDecl, x: Call, { place, isStore, coordinate }: TexelAccess) {
  const valueOf = (name: string): Expr | undefined =>
    x.args[callee.params.findIndex((p) => p.name === name)];
  return {
    place: substituted(place, valueOf),
    isStore,
    coordinate: coordinate && substituted(coordinate, valueOf),
  };
}

const isTheSame = (a: TexelAccess, b: TexelAccess): boolean =>
  a.isStore === b.isStore &&
  sameExpr(a.place, b.place) &&
  (a.coordinate === undefined || b.coordinate === undefined
    ? a.coordinate === b.coordinate
    : sameExpr(a.coordinate, b.coordinate));

const isNeverStored = (t: ShaderType): boolean =>
  t.kind === 'texture' ||
  t.kind === 'depth-texture' ||
  (t.kind === 'storage-texture' && t.access === 'read');

function addTo(found: TexelAccess[], access: TexelAccess): void {
  if (isNeverStored(access.place.type)) return;
  const alike = found.filter((other) => other.isStore === access.isStore);
  const kept = alike.length < MOST_ACCESSES ? access : { ...access, coordinate: undefined };
  if (!found.some((other) => isTheSame(other, kept))) found.push(kept);
}

function summaryOf(f: FuncDecl, functions: Functions, known: Summaries): readonly TexelAccess[] {
  const summary = known.get(f.name);
  if (summary !== undefined) return summary;
  known.set(f.name, [...everyHandle(f, true), ...everyHandle(f, false)]);
  const own = inParameterNames(f);
  const found: TexelAccess[] = [];
  const add = (place: Expr | undefined, isStore: boolean, coordinate: Expr | undefined): void => {
    const named = place && own(place);
    if (named === undefined) everyHandle(f, isStore).forEach((access) => addTo(found, access));
    else addTo(found, { place: named, isStore, coordinate: coordinate && own(coordinate) });
  };
  const see = (e: Expr): void =>
    eachExpr(e, (y) => {
      if (y.op !== 'call') return;
      const callee = functions.get(y.fn);
      if (callee !== undefined) {
        for (const access of summaryOf(callee, functions, known)) {
          const given = asGiven(callee, y, access);
          add(given.place, given.isStore, given.coordinate);
        }
        return;
      }
      if (MEASURES.test(y.fn)) return;
      y.args.forEach((place, k) => {
        if (!isMemoryName(place.type)) return;
        const access = callArgAccess(y, k);
        add(place, writesPlace(access), access === 'append' ? undefined : y.args[k + 1]);
      });
    });
  const visit = (s: Stmt): void => eachStmtExpr(s, see, visit);
  f.body.forEach(visit);
  known.set(f.name, found);
  return found;
}

type Summaries = Map<string, readonly TexelAccess[]>;
const SUMMARIES = new WeakMap<Functions, Summaries>();

export function texelsOf(x: Call, functions: Functions): readonly TexelAccess[] {
  const callee = functions.get(x.fn);
  if (callee === undefined) return [];
  const known = SUMMARIES.get(functions) ?? new Map<string, readonly TexelAccess[]>();
  SUMMARIES.set(functions, known);
  return summaryOf(callee, functions, known).flatMap((access) => {
    const { place, isStore, coordinate } = asGiven(callee, x, access);
    return place === undefined ? [] : [{ place, isStore, coordinate }];
  });
}
