// Implements: Rule 11.27 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { mapStmtExpr } from '../ir/visit.js';
import { mapExpr } from '../passes/opt/ir-transform.js';
import { constTable } from '../passes/const-expr.js';
import { constValue, type Components } from '../passes/const-value.js';
import { namesInModule } from '../passes/fresh-names.js';
import { markMade } from '../ir/made.js';

const isF32 = (t: ShaderType): boolean =>
  (t.kind === 'scalar' && t.scalar === 'f32') || (t.kind === 'vec' && t.elem === 'f32');

const toBool = (t: ShaderType): ShaderType =>
  t.kind === 'vec' ? { ...t, elem: 'bool' } : { kind: 'scalar', scalar: 'bool' };

function helperDecl(name: string, t: ShaderType): FuncDecl {
  const p = (n: string): Expr => ({ op: 'param', type: t, name: n });
  const b = toBool(t);
  const [lo, hi, x] = [p('lo'), p('hi'), p('x')];
  return {
    name,
    params: ['lo', 'hi', 'x'].map((n) => ({ name: n, type: t })),
    ret: t,
    body: [
      {
        s: 'return',
        expr: {
          op: 'select',
          type: t,
          cond: { op: 'compare', type: b, cop: '==', a: lo, b: hi },
          ifTrue: settled(t, lo, x),
          ifFalse: { op: 'call', type: t, fn: 'smoothstep', args: [lo, hi, x] },
        },
      },
    ],
  };
}

const settled = (t: ShaderType, lo: Expr, x: Expr): Expr => ({
  op: 'construct',
  type: t,
  args: [{ op: 'compare', type: toBool(t), cop: '>', a: x, b: lo }],
});

export function smoothstepEqualEdges(m: ModuleDecl, edges: 'all' | 'constant' = 'all'): ModuleDecl {
  const consts = constTable(m);
  let taken: Set<string> | undefined;
  const helpers = new Map<string, FuncDecl>();
  const helperFor = (t: ShaderType): FuncDecl => {
    const tag = t.kind === 'vec' ? `vec${String(t.n)}` : 'f32';
    let h = helpers.get(tag);
    if (h === undefined) {
      taken ??= namesInModule(m);
      let name = `_smoothstep_${tag}`;
      if (taken.has(name)) name += '_';
      for (let n = 1; taken.has(name); n++) name = `_smoothstep_${tag}_${String(n)}`;
      h = markMade(helperDecl(name, t));
      helpers.set(tag, h);
    }
    return h;
  };
  const funcs = m.funcs.map((fn) => {
    const locals = new Map<string, Components>();
    const seen = new Set<string>();
    const env = { consts, locals };
    const route = (e: Expr): Expr => {
      if (e.op !== 'call' || e.fn !== 'smoothstep' || e.declRef !== undefined || !isF32(e.type))
        return e;
      const [lo, hi, x] = e.args as [Expr, Expr, Expr];
      const a = constValue(lo, env);
      const b = a && constValue(hi, env);
      const equal = a && b && a.map((v, i) => +(Math.fround(v) === Math.fround(b[i]!)));
      if (equal?.every((v) => v === 0)) return e;
      if (equal?.every((v) => v === 1)) return settled(e.type, lo, x);
      if (equal === undefined && edges === 'constant') return e;
      const helper = helperFor(e.type);
      return { ...e, fn: helper.name, declRef: helper };
    };
    const visit = (s: Stmt): Stmt => {
      const r = mapStmtExpr(s, (e) => mapExpr(e, route), visit);
      if (r.s === 'let' || r.s === 'var') {
        const v = r.s === 'let' && !seen.has(r.name) ? constValue(r.expr, env) : undefined;
        seen.add(r.name);
        if (v === undefined) locals.delete(r.name);
        else locals.set(r.name, v);
      }
      return r;
    };
    return { ...fn, body: fn.body.map(visit) };
  });
  return { ...m, funcs: [...helpers.values(), ...funcs] };
}
