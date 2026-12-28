import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../../ir/nodes.js';
import { eachStmtExpr } from '../../../ir/visit.js';
import { constValue, type Components } from '../../const-value.js';

type Constants = ReadonlyMap<string, Components>;

export function constantsOf(m: ModuleDecl): Constants {
  const consts = new Map<string, Components>();
  for (const { name, cpuValue, valueExpr } of m.consts) {
    const value =
      valueExpr !== undefined
        ? constValue(valueExpr, { consts })
        : typeof cpuValue === 'number'
          ? [cpuValue]
          : undefined;
    if (value !== undefined) consts.set(name, value);
  }
  return consts;
}

function constantLetsOf(f: FuncDecl, consts: Constants): Constants {
  const locals = new Map<string, Components>();
  const declared = new Set(f.params.map((p) => p.name));
  const visit = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') {
      const value = s.s === 'let' ? constValue(s.expr, { consts, locals }) : undefined;
      if (value === undefined || declared.has(s.name)) locals.delete(s.name);
      else locals.set(s.name, value);
      declared.add(s.name);
    }
    eachStmtExpr(s, () => {}, visit);
  };
  f.body.forEach(visit);
  return locals;
}

export function constantIn(f: FuncDecl, consts: Constants): (e: Expr) => number | undefined {
  let locals: Constants | undefined;
  return (e) => {
    locals ??= constantLetsOf(f, consts);
    const value = constValue(e, { consts, locals });
    return value?.every((v) => v === value[0]) ? value[0] : undefined;
  };
}
