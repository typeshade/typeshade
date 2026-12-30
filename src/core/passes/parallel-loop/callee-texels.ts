import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren } from '../../ir/visit.js';
import { callArgAccess, writesPlace } from '../access.js';
import { isMemoryName } from '../caller-memory.js';
import { collectLocals } from '../opt/expr-utils/statements.js';
import { isName } from './expression-equality.js';
import { rootName } from './statement-walk.js';

type Call = Expr & { op: 'call' };
type Functions = ReadonlyMap<string, FuncDecl>;

export interface TexelAccess {
  readonly place: Expr;
  readonly isStore: boolean;
  readonly coordinate: Expr | undefined;
}

const MEASURES = /^textureDimensions/;

function valuesInCallerNames(callee: FuncDecl, x: Call): (e: Expr) => Expr | undefined {
  const values = new Map<string, Expr | undefined>();
  callee.params.forEach((p, k) => values.set(p.name, x.args[k]));
  const locals = new Set<string>();
  collectLocals(callee.body, locals);
  for (const name of locals) values.set(name, undefined);
  const lets = new Map<string, Expr>();
  const visit = (s: Stmt): void => {
    if (s.s === 'let') lets.set(s.name, s.expr);
    if (s.s === 'assign' || s.s === 'assignOp') values.set(rootName(s.target) ?? '', undefined);
    eachStmtExpr(s, () => {}, visit);
  };
  callee.body.forEach(visit);
  const inCallerNames = (e: Expr): Expr | undefined => {
    let isKnown = true;
    const replace = (y: Expr): Expr => {
      if (y.op === 'call' && y.declRef !== undefined) isKnown = false;
      if (!isName(y)) return mapChildren(y, replace);
      const written = lets.get(y.name);
      const value = values.get(y.name) ?? (written && inCallerNames(written));
      if (value === undefined) isKnown = false;
      return value ?? y;
    };
    const replaced = replace(e);
    return isKnown ? replaced : undefined;
  };
  return inCallerNames;
}

const handlesGivenTo = (x: Call, isStore: boolean): readonly TexelAccess[] =>
  x.args
    .filter((arg) => isMemoryName(arg.type))
    .map((place) => ({ place, isStore, coordinate: undefined }));

export function texelsOf(
  x: Call,
  functions: Functions,
  running: ReadonlySet<string> = new Set(),
): readonly TexelAccess[] {
  const callee = functions.get(x.fn);
  if (callee === undefined) return [];
  if (running.has(x.fn)) return [...handlesGivenTo(x, true), ...handlesGivenTo(x, false)];
  const inCallerNames = valuesInCallerNames(callee, x);
  const found: TexelAccess[] = [];
  const add = ({ place, isStore, coordinate }: TexelAccess): void => {
    const given = inCallerNames(place);
    if (given === undefined) found.push(...handlesGivenTo(x, isStore));
    else found.push({ place: given, isStore, coordinate: coordinate && inCallerNames(coordinate) });
  };
  const see = (e: Expr): void =>
    eachExpr(e, (y) => {
      if (y.op !== 'call' || MEASURES.test(y.fn)) return;
      if (functions.has(y.fn))
        return texelsOf(y, functions, new Set([...running, x.fn])).forEach(add);
      y.args.forEach((place, k) => {
        if (!isMemoryName(place.type)) return;
        const access = callArgAccess(y, k);
        const coordinate = access === 'append' ? undefined : y.args[k + 1];
        add({ place, isStore: writesPlace(access), coordinate });
      });
    });
  const visit = (s: Stmt): void => eachStmtExpr(s, see, visit);
  callee.body.forEach(visit);
  return found;
}
