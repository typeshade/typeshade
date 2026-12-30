// Implements: Rule 7.5 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, Stmt } from '../ir/nodes.js';
import { eachStmtExpr, mapChildren } from '../ir/visit.js';
import { callArgAccess } from './access.js';
import { isMemoryName } from './caller-memory.js';
import { collectLocals } from './opt/expr-utils/statements.js';

type Call = Expr & { op: 'call' };

const FIXED_SIZES: ReadonlySet<string> = new Set([
  'textureDimensions',
  'textureNumLayers',
  'textureNumLevels',
  'textureNumSamples',
]);

const measures = (call: Call, at: number): boolean =>
  at === 0 && call.declRef === undefined && FIXED_SIZES.has(call.fn);

export type Reads = 'its content' | 'which memory it is';

export function eachMemoryRead(
  e: Expr,
  visit: (e: Expr, reads: Reads) => void,
  isRead: (call: Call, at: number) => boolean = () => true,
  reads: Reads = 'its content',
): void {
  visit(e, reads);
  const ofPart = (c: Expr): Reads => (isMemoryName(c.type) ? reads : 'its content');
  if (e.op !== 'call') {
    mapChildren(e, (c) => {
      eachMemoryRead(c, visit, isRead, ofPart(c));
      return c;
    });
    return;
  }
  e.args.forEach((arg, at) => {
    if (callArgAccess(e, at) === 'length') return;
    const isMeasured = measures(e, at) || !isRead(e, at);
    eachMemoryRead(arg, visit, isRead, isMeasured ? 'which memory it is' : ofPart(arg));
  });
}

interface Given {
  readonly fn: FuncDecl;
  readonly at: number;
}

const givenIn = ({ declRef }: Call, at: number, arg: Expr): Given | undefined =>
  declRef === undefined || !isMemoryName(arg.type) ? undefined : { fn: declRef, at };

export function isReadThrough(call: Call, at: number): boolean {
  const first = givenIn(call, at, call.args[at]!);
  if (first === undefined) return true;
  const asked = new Map([[`${first.fn.name} ${String(at)}`, first]]);
  let isRead = false;
  for (const { fn, at: held } of asked.values()) {
    const name = fn.params[held]?.name;
    const isHeld = (e: Expr): boolean => (e.op === 'param' || e.op === 'varref') && e.name === name;
    const follow = (x: Call, i: number): boolean => {
      const next = givenIn(x, i, x.args[i]!);
      if (next === undefined || !isHeld(x.args[i]!)) return true;
      const key = `${next.fn.name} ${String(i)}`;
      if (!asked.has(key)) asked.set(key, next);
      return false;
    };
    const visit = (s: Stmt): void =>
      eachStmtExpr(
        s,
        (e) =>
          eachMemoryRead(
            e,
            (x, reads) => (isRead ||= reads === 'its content' && isHeld(x)),
            follow,
          ),
        visit,
      );
    fn.body.forEach(visit);
  }
  return isRead;
}

export function moduleNamesReadBy(callee: FuncDecl): ReadonlySet<string> {
  const names = new Set<string>();
  const seen = new Set([callee]);
  for (const f of seen) {
    const owned = new Set(f.params.map((p) => p.name));
    collectLocals(f.body, owned);
    const visit = (s: Stmt): void =>
      eachStmtExpr(
        s,
        (e) =>
          eachMemoryRead(
            e,
            (x, reads) => {
              if (x.op === 'call' && x.declRef !== undefined) seen.add(x.declRef);
              if (x.op !== 'varref' || owned.has(x.name)) return;
              if (!isMemoryName(x.type) || reads === 'its content') names.add(x.name);
            },
            isReadThrough,
          ),
        visit,
      );
    f.body.forEach(visit);
  }
  return names;
}
