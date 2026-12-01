import type { ShaderType, StructDecl, FuncDecl, Expr, Stmt } from '../../ir/index.js';
import { eachExpr, eachStmtExpr } from '../../ir/visit.js';
import { UnsupportedFeatureError } from '../../backend.js';
import { glslZero } from './spelling.js';

export const localLegalizationState: {
  zeroStructs: ReadonlyMap<string, StructDecl> | undefined;
  writtenFirst: ReadonlySet<string>;
} = { zeroStructs: undefined, writtenFirst: new Set() };

export function writtenFirst(funcs: readonly FuncDecl[]): Set<string> {
  const covered = new Set<string>();
  const bare = new Set<string>();
  const reads = (s: Stmt, name: string): boolean => {
    let hit = false;
    const seen = (e: Expr): void =>
      eachExpr(e, (x) => {
        if (x.op === 'varref' && x.name === name) hit = true;
      });
    if (s.s === 'assign' && s.target.op === 'varref' && s.target.name === name) seen(s.expr);
    else eachStmtExpr(s, seen);
    return hit;
  };
  const writesFirst = (body: readonly Stmt[], name: string): boolean => {
    for (const st of body) {
      if (reads(st, name)) return false;
      if (st.s === 'assign' && st.target.op === 'varref' && st.target.name === name) return true;
    }
    return false;
  };
  const walk = (body: readonly Stmt[]): void => {
    body.forEach((st, i) => {
      if (st.s === 'var' && st.init === undefined) {
        const next = body[i + 1];
        const first =
          next?.s === 'if' &&
          next.elseBody !== undefined &&
          next.arms.every((a) => {
            let inCond = false;
            eachExpr(a.cond, (x) => {
              if (x.op === 'varref' && x.name === st.name) inCond = true;
            });
            return !inCond && writesFirst(a.body, st.name);
          }) &&
          writesFirst(next.elseBody, st.name);
        (first ? covered : bare).add(st.name);
      }
      if (st.s === 'if') {
        for (const a of st.arms) walk(a.body);
        if (st.elseBody) walk(st.elseBody);
      } else if (st.s === 'for') {
        walk([st.init]);
        walk(st.body);
      } else if (st.s === 'switch') {
        for (const c of st.cases) walk(c.body);
        if (st.defaultBody) walk(st.defaultBody);
      }
    });
  };
  for (const f of funcs) walk(f.body);
  for (const name of bare) covered.delete(name);
  return covered;
}

export function localZero(t: ShaderType): string {
  try {
    return glslZero(t, localLegalizationState.zeroStructs);
  } catch (e) {
    if (e instanceof UnsupportedFeatureError) return '';
    throw e;
  }
}
