import type { Expr, FuncDecl, ModuleDecl } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { mapStmt } from '../passes/opt/ir-transform.js';

const literalComponents = (e: Expr): readonly number[] | undefined => {
  if (e.op === 'lit') return typeof e.value === 'number' ? [e.value] : undefined;
  if (e.op === 'unop' && e.a.op === 'lit' && typeof e.a.value === 'number') return [-e.a.value];
  if (e.op === 'construct' && e.type.kind === 'vec') {
    const parts = e.args.map(literalComponents);
    if (parts.some((p) => p === undefined)) return undefined;
    const flat = parts.flatMap((p) => p!);
    return flat.length === 1 ? new Array<number>(e.type.n).fill(flat[0]!) : flat;
  }
  return undefined;
};

const edgesDifferConstants = (lo: Expr, hi: Expr): boolean => {
  const a = literalComponents(lo);
  const b = literalComponents(hi);
  return (
    a !== undefined && b !== undefined && a.length === b.length && a.every((v, i) => v !== b[i])
  );
};

const typeTag = (t: ShaderType): string | undefined =>
  t.kind === 'scalar' && t.scalar === 'f32'
    ? 'f32'
    : t.kind === 'vec' && t.elem === 'f32'
      ? `vec${String(t.n)}`
      : undefined;

const boolOf = (t: ShaderType): ShaderType =>
  t.kind === 'vec' ? { kind: 'vec', n: t.n, elem: 'bool' } : { kind: 'scalar', scalar: 'bool' };

export function smoothstepEqualEdges(m: ModuleDecl, prefix = '_ts_smoothstep'): ModuleDecl {
  const taken = new Set<string>([
    ...m.consts.map((d) => d.name),
    ...m.structs.map((d) => d.name),
    ...m.bindings.map((d) => d.name),
    ...m.funcs.map((d) => d.name),
    ...(m.vars ?? []).map((d) => d.name),
    ...(m.externs ?? []).map((d) => d.name),
    ...(m.overrides ?? []).map((d) => d.name),
  ]);
  const helpers = new Map<string, FuncDecl>();
  const helperFor = (t: ShaderType, tag: string): FuncDecl => {
    const have = helpers.get(tag);
    if (have !== undefined) return have;
    let name = `${prefix}_${tag}`;
    for (let n = 1; taken.has(name); n++) name = `${prefix}_${tag}_${String(n)}`;
    taken.add(name);
    const p = (n: string): Expr => ({ op: 'param', type: t, name: n });
    const b = boolOf(t);
    const helper: FuncDecl = {
      name,
      params: [
        { name: 'lo', type: t },
        { name: 'hi', type: t },
        { name: 'x', type: t },
      ],
      ret: t,
      body: [
        {
          s: 'return',
          expr: {
            op: 'select',
            type: t,
            cond: { op: 'compare', type: b, cop: '==', a: p('lo'), b: p('hi') },
            ifTrue: {
              op: 'construct',
              type: t,
              args: [{ op: 'compare', type: b, cop: '>', a: p('x'), b: p('lo') }],
            },
            ifFalse: { op: 'call', type: t, fn: 'smoothstep', args: [p('lo'), p('hi'), p('x')] },
          },
        },
      ],
    };
    helpers.set(tag, helper);
    return helper;
  };
  const route = (e: Expr): Expr => {
    if (e.op !== 'call' || e.fn !== 'smoothstep' || e.declRef !== undefined || e.args.length !== 3)
      return e;
    const [lo, hi, x] = e.args as [Expr, Expr, Expr];
    if (edgesDifferConstants(lo, hi)) return e;
    const tag = typeTag(e.type);
    if (tag === undefined) return e;
    const helper = helperFor(e.type, tag);
    return { op: 'call', type: e.type, fn: helper.name, args: [lo, hi, x], declRef: helper };
  };
  const funcs = m.funcs.map((f) => ({ ...f, body: f.body.map((s) => mapStmt(s, route)) }));
  if (helpers.size === 0) return m;
  return { ...m, funcs: [...helpers.values(), ...funcs] };
}
