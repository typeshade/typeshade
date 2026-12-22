import type { Expr, FuncDecl, ModuleDecl, ShaderType } from '../ir/index.js';
import { boolT, f32T } from '../ir/index.js';
import { mapModuleExprs } from '../passes/opt/ir-transform.js';

const LEAST_NORMAL = 2 ** -126;
const FLUSH = 'flushSubnormal';

const lit = (value: number): Expr => ({ op: 'lit', type: f32T, value });

function flushFn(name: string, type: ShaderType, lanes: number): FuncDecl {
  const x: Expr = { op: 'param', type, name: 'x' };
  const flushed = (lane: Expr): Expr => ({
    op: 'select',
    type: f32T,
    cond: {
      op: 'compare',
      type: boolT,
      cop: '<',
      a: { op: 'call', type: f32T, fn: 'abs', args: [lane] },
      b: lit(LEAST_NORMAL),
    },
    ifTrue: lit(0),
    ifFalse: lane,
  });
  const laneOf = (i: number): Expr =>
    lanes === 1 ? x : { op: 'member', type: f32T, base: x, field: 'xyzw'[i]! };
  const each = Array.from({ length: lanes }, (_, i) => flushed(laneOf(i)));
  const expr: Expr = lanes === 1 ? each[0]! : { op: 'construct', type, args: each };
  return { name, params: [{ name: 'x', type }], ret: type, body: [{ s: 'return' as const, expr }] };
}

const lanesOf = (t: ShaderType): number =>
  t.kind === 'scalar' && t.scalar === 'f32' ? 1 : t.kind === 'vec' && t.elem === 'f32' ? t.n : 0;

/** `m`, whose every f32 operation gives 0 for a subnormal result, as a device that flushes does. */
export function flushSubnormals(m: ModuleDecl): ModuleDecl {
  const mapped = mapModuleExprs(m, (e) => {
    const lanes = lanesOf(e.type);
    if (e.op !== 'binop' || lanes === 0) return e;
    return { op: 'call', type: e.type, fn: `${FLUSH}${lanes}`, args: [e] };
  });
  const types: readonly ShaderType[] = [
    f32T,
    ...([2, 3, 4] as const).map((n): ShaderType => ({ kind: 'vec', n, elem: 'f32' })),
  ];
  const helpers = types.map((t) => flushFn(`${FLUSH}${lanesOf(t)}`, t, lanesOf(t)));
  return { ...mapped, funcs: [...helpers, ...mapped.funcs] };
}
