import type { Expr, FuncDecl, ShaderType, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { isAtomicIntrinsic } from '../intrinsics.js';
import { isScalar, widthOf } from './shapes.js';

interface ParamUse {
  reads: number;
  wrapped: number;
  written: boolean;
}

export function paramUses(
  f: FuncDecl,
  fnNames: ReadonlySet<string>,
  params: ReadonlyMap<string, FuncDecl['params']>,
): ReadonlyMap<string, ParamUse> {
  const uses = new Map<string, ParamUse>();
  const types = new Map<string, ShaderType>();
  for (const p of f.params) {
    uses.set(p.name, { reads: 0, wrapped: 0, written: uses.has(p.name) });
    types.set(p.name, p.type);
  }
  const shaped = (t: ShaderType, decl: ShaderType): boolean => {
    const w = widthOf(decl);
    return w === undefined ? isScalar(t) : widthOf(t) === w;
  };
  const write = (e: Expr | undefined): void => {
    let x = e;
    while (x !== undefined && (x.op === 'member' || x.op === 'index' || x.op === 'call'))
      x = x.op === 'call' ? x.args[0] : x.base;
    if (x !== undefined && (x.op === 'param' || x.op === 'varref')) {
      const u = uses.get(x.name);
      if (u !== undefined) u.written = true;
    }
  };
  const visit = (x: Expr): void => {
    if (x.op === 'param' || x.op === 'varref') {
      const u = uses.get(x.name);
      if (u !== undefined) u.reads++;
      return;
    }
    if (x.op !== 'call') return;
    const a = x.args[0];
    if (
      x.fn === '__fround' &&
      x.args.length === 1 &&
      !(x.declRef !== undefined && fnNames.has(x.fn)) &&
      a !== undefined &&
      a.op === 'param'
    ) {
      const u = uses.get(a.name);
      const t = types.get(a.name);
      if (u !== undefined && t !== undefined && shaped(a.type, t) && shaped(x.type, t)) u.wrapped++;
    }
    if (x.declRef === undefined && isAtomicIntrinsic(x.fn)) write(a);
    params.get(x.fn)?.forEach((p, i) => {
      if (p.mode === 'inout') write(x.args[i]);
    });
  };
  const stmt = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') {
      const u = uses.get(s.name);
      if (u !== undefined) u.written = true;
    }
    if (s.s === 'assign' || s.s === 'assignOp') write(s.target);
    eachStmtExpr(s, (e) => eachExpr(e, visit), stmt);
  };
  for (const s of f.body) stmt(s);
  return uses;
}
