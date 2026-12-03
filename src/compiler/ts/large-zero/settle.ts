import type { Expr, FuncDecl, Stmt, StructDecl } from '../../../core/ir/nodes.js';
import { boolT, u32T, type ShaderType } from '../../../core/ir/types.js';
import { mapChildren } from '../../../core/ir/visit.js';
import { isLargeZero, zeroOfType } from './marker.js';

type Structs = ReadonlyMap<string, StructDecl>;
type ArrayType = Extract<ShaderType, { kind: 'array' }>;

class Settle {
  private n = 0;
  constructor(private readonly structs: Structs) {}

  private fresh(prefix: string): string {
    return `${prefix}${this.n++}`;
  }

  private loop(target: Expr, type: ArrayType): Stmt {
    const name = this.fresh('_zi');
    const i: Expr = { op: 'varref', type: u32T, name };
    const place: Expr = { op: 'index', type: type.elem, base: target, idx: i };
    const elem = zeroOfType(type.elem, this.structs)!;
    const lit = (value: number): Expr => ({ op: 'lit', type: u32T, value });
    return {
      s: 'for',
      init: { s: 'var', name, type: u32T, init: lit(0) },
      cond: { op: 'compare', type: boolT, cop: '<', a: i, b: lit(type.size!) },
      update: {
        s: 'assign',
        target: i,
        expr: { op: 'binop', type: u32T, bop: '+', a: i, b: lit(1) },
      },
      body: this.stmt({ s: 'assign', target: place, expr: elem }),
    };
  }

  private hoist(e: Expr, pre: Stmt[]): Expr {
    if (isLargeZero(e)) {
      const name = this.fresh('_zero');
      pre.push({ s: 'var', name, type: e.type });
      return { op: 'varref', type: e.type, name };
    }
    return mapChildren(e, (c) => this.hoist(c, pre));
  }

  stmt(s: Stmt): Stmt[] {
    if (s.s === 'var' && s.init !== undefined && isLargeZero(s.init))
      return [{ s: 'var', name: s.name, type: s.type, ...(s.span ? { span: s.span } : {}) }];
    if (s.s === 'let' && isLargeZero(s.expr))
      return [{ s: 'var', name: s.name, type: s.expr.type, ...(s.span ? { span: s.span } : {}) }];
    if (s.s === 'assign' && isLargeZero(s.expr) && s.expr.type.kind === 'array')
      return [this.loop(s.target, s.expr.type)];
    const pre: Stmt[] = [];
    const h = (e: Expr): Expr => this.hoist(e, pre);
    let out: Stmt;
    switch (s.s) {
      case 'let':
        out = { ...s, expr: h(s.expr) };
        break;
      case 'var':
        out = s.init === undefined ? s : { ...s, init: h(s.init) };
        break;
      case 'assign':
      case 'assignOp':
        out = { ...s, target: h(s.target), expr: h(s.expr) };
        break;
      case 'call':
        out = { ...s, expr: h(s.expr) };
        break;
      case 'return':
        out = s.expr === undefined ? s : { ...s, expr: h(s.expr) };
        break;
      case 'if':
        out = {
          ...s,
          arms: s.arms.map((a) => ({ cond: h(a.cond), body: this.body(a.body) })),
          ...(s.elseBody ? { elseBody: this.body(s.elseBody) } : {}),
        };
        break;
      case 'for':
        out = { ...s, body: this.body(s.body) };
        break;
      case 'switch':
        out = {
          ...s,
          scrut: h(s.scrut),
          cases: s.cases.map((c) => ({ ...c, body: this.body(c.body) })),
          ...(s.defaultBody ? { defaultBody: this.body(s.defaultBody) } : {}),
        };
        break;
      default:
        out = s;
    }
    return [...pre, out];
  }

  body(b: readonly Stmt[]): Stmt[] {
    return b.flatMap((s) => this.stmt(s));
  }
}

export function settleLargeZeros(
  funcs: readonly FuncDecl[],
  structs: readonly StructDecl[],
): FuncDecl[] {
  const settle = new Settle(new Map(structs.map((d) => [d.name, d])));
  return funcs.map((f) => ({ ...f, body: settle.body(f.body) }));
}

export function settleLargeZeroVar<V extends { readonly init?: Expr }>(v: V): V {
  if (v.init === undefined || !isLargeZero(v.init)) return v;
  const { init: _init, ...rest } = v;
  return rest as unknown as V;
}
