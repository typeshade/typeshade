// Implements: Rule 11.5 (docs/language-design.md; traced in reqs/).

import type { Expr, ModuleDecl, ShaderType, Stmt } from '../ir/index.js';
import { eachExpr, eachStmtExpr } from '../ir/visit.js';
import { DOUBLE_ONLY_MATH, F64_DERIVATIVES } from '../fp64/twins.js';
import { compoundValue } from '../ir/compound-value.js';
import { proveKernels } from './parallel-loop.js';
import { SUBGROUP_FOLDS, SUBGROUP_LANE_READS } from '../intrinsics.js';
import type { DeterminismEntry } from './determinism/types.js';
import { isGather, accuracyOf } from './determinism/accuracy.js';
export { accuracyOf } from './determinism/accuracy.js';
export type {
  DeterminismKind,
  DeterminismAccuracy,
  DeterminismEntry,
} from './determinism/types.js';

const EMULATED_BOUND =
  'emulated double: f32 pairs whose error terms hold while the driver neither reassociates nor fuses them, which WGSL §15.7.5 allows and the _fp64 guard texture prevents';

function floatElemOf(t: ShaderType): 'f32' | 'f64' | undefined {
  switch (t.kind) {
    case 'scalar':
      return t.scalar === 'f32' ? 'f32' : undefined;
    case 'vec':
      return t.elem === 'f32' ? 'f32' : undefined;
    case 'f64':
    case 'vec64':
      return 'f64';
    case 'mat':
      return t.elem;
    default:
      return undefined;
  }
}

const isMat = (t: ShaderType): boolean => t.kind === 'mat';
const isVector = (t: ShaderType): boolean => t.kind === 'vec' || t.kind === 'vec64';

function binopName(e: Extract<Expr, { op: 'binop' }>): string {
  if (e.bop !== '*') return e.bop;
  const a = e.a.type;
  const b = e.b.type;
  if (isMat(a) && isMat(b)) return 'mat * mat';
  if (isMat(a) && isVector(b)) return 'mat * vec';
  if (isVector(a) && isMat(b)) return 'vec * mat';
  return '*';
}

type Hit = Omit<DeterminismEntry, 'count' | 'where'>;

const F64_EMULATED: ReadonlySet<string> = new Set([
  '+',
  '-',
  '*',
  '/',
  '%',
  'ceil',
  'cbrt',
  'expm1',
  'log10',
  'log1p',
  'floor',
  'round',
  'trunc',
]);

const PACK_FLOAT_ARG: ReadonlySet<string> = new Set([
  'pack4x8unorm',
  'pack4x8snorm',
  'pack2x16unorm',
  'pack2x16snorm',
]);

function floatReadOf(op: string, e: Extract<Expr, { op: 'call' }>): ShaderType {
  if (PACK_FLOAT_ARG.has(op)) return e.args[0]?.type ?? e.type;
  if (isGather(op) && floatElemOf(e.type) === undefined)
    return e.args.find((a) => floatElemOf(a.type) !== undefined)?.type ?? e.type;
  return e.type;
}

function hitOf(e: Expr): Hit | undefined {
  let op: string;
  if (e.op === 'binop') op = binopName(e);
  else if (e.op === 'call' && e.declRef === undefined) op = DOUBLE_ONLY_MATH[e.fn] ?? e.fn;
  else return undefined;
  const elem = floatElemOf(e.op === 'call' ? floatReadOf(op, e) : e.type);
  if (elem === undefined) return undefined;
  if (SUBGROUP_FOLDS.has(op)) return { op, elem, kind: 'order', accuracy: SUBGROUP_ORDER_BOUND };
  if (SUBGROUP_LANE_READS.has(op) && e.op === 'call') {
    const lane = e.args[1];
    if (lane === undefined || (lane.op === 'lit' && lane.value === 0)) return undefined;
    return { op, elem, kind: 'target', accuracy: SUBGROUP_LANE_BOUND, note: SUBGROUP_LANE_NOTE };
  }
  const acc = accuracyOf(op);
  if (elem === 'f64' && !F64_DERIVATIVES.has(op)) {
    const listed =
      F64_EMULATED.has(op) ||
      op.startsWith('mat') ||
      op.startsWith('vec * ') ||
      (acc !== undefined && acc.kind !== 'exact');
    return listed ? { op, elem, kind: 'emulated', accuracy: EMULATED_BOUND } : undefined;
  }
  if (acc === undefined || acc.kind === 'exact') return undefined;
  return acc.note === undefined
    ? { op, elem, kind: acc.kind, accuracy: acc.bound }
    : { op, elem, kind: acc.kind, accuracy: acc.bound, note: acc.note };
}

const SUBGROUP_ORDER_BOUND =
  "the order the device folds its subgroup in, which differs by device and by subgroup size; on the CPU oracle and on GLSL ES 3.00 a subgroup is one invocation (Rule 11.21), so the fold is the lane's own value";
const SUBGROUP_LANE_BOUND =
  "the named lane's value on WebGPU; on the CPU oracle and on GLSL ES 3.00 a subgroup is one invocation (Rule 11.21), so the call gives the lane's own value";
const SUBGROUP_LANE_NOTE =
  'a program that reads another lane computes something else on a subgroup of one; a read of lane 0 is not listed, since that is the lane the two tiers have, and an integer read differs the same way and is not listed, since this report is by float kind';

const ORDER_BOUND =
  "one answer on every tier: the 256-wide tree of Rule 7.2, which may differ from the loop's sequential order in the last places";

const SCATTER_BOUND =
  "one answer on the CPU tier: the 256-wide tree of Rule 7.2 over the iterations, which may differ from the loop's sequential order in the last places; no GPU tier lowers it yet, so the answer holds only where it runs";

function orderHits(m: ModuleDecl): ReadonlyMap<string, readonly Hit[]> {
  const out = new Map<string, Hit[]>();
  for (const proof of proveKernels(m, { cpuScatterF32: true }))
    for (const loop of proof.loops) {
      if (!loop.ok) continue;
      const hits = out.get(proof.fn) ?? [];
      for (const r of loop.reductions) {
        if (r.op !== '+' && r.op !== '*') continue;
        const elem = floatElemOf(r.type);
        if (elem === undefined) continue;
        hits.push({ op: r.op, elem, kind: 'order', accuracy: ORDER_BOUND });
      }
      for (const w of loop.writes)
        if (w.kind === 'scatter' && w.float === true)
          hits.push({ op: '+', elem: 'f32', kind: 'order', accuracy: SCATTER_BOUND });
      if (hits.length > 0) out.set(proof.fn, hits);
    }
  return out;
}

/** The operations in `m` whose result may differ by driver, one entry per operation and float
 *  kind, in order of first appearance over the module constants, the module variables and the
 *  functions: a builtin with a ULP or absolute bound (`sin`, `exp`, `atan2`, `/`), one
 *  inherited from a formula the driver may reassociate or fuse (`pow`, `mix`, `normalize`,
 *  `fma`, `fract`, the matrix products), a derivative or `determinant`, a filtered texture read
 *  or gather, an operation the GLSL ES 3.00 spelling may answer differently (the `pack`
 *  builtins, `quantizeToF16`), every emulated `f64` arithmetic operator, rounding builtin and
 *  bounded builtin, and each floating-point reduction of a kernel function's loop, which runs
 *  in the tree order (`order`, after the function's own operations). Empty when every operation
 *  in the module has one answer under the assumption the module header states, which is when a
 *  GPU result and the CPU oracle can differ only by the oracle's own rounding and never by the
 *  driver's choice. A `raw` statement is opaque and contributes nothing; a call to the module's
 *  own helper is not listed itself, its body is.
 *  {@link accuracyOf} answers for a single operation.
 *
 *  Exported from `typeshade`; `compile()` returns it as `determinism`.
 */
export function determinismReport(m: ModuleDecl): readonly DeterminismEntry[] {
  const rows = new Map<string, { hit: Hit; count: number; where: Set<string> }>();
  const add = (hit: Hit, site: string) => {
    const key = `${hit.kind === 'order' ? 'order ' : ''}${hit.elem} ${hit.op}`;
    const row = rows.get(key);
    if (row === undefined) rows.set(key, { hit, count: 1, where: new Set([site]) });
    else {
      row.count++;
      row.where.add(site);
    }
  };
  const visitorFor = (site: string) => (e: Expr) => {
    const hit = hitOf(e);
    if (hit !== undefined) add(hit, site);
  };
  const orders = orderHits(m);
  for (const c of m.consts)
    if (c.valueExpr !== undefined) eachExpr(c.valueExpr, visitorFor(c.name));
  for (const v of m.vars ?? []) if (v.init !== undefined) eachExpr(v.init, visitorFor(v.name));
  for (const fn of m.funcs) {
    const visit = visitorFor(fn.name);
    const see = (s: Stmt): void => {
      if (s.s === 'assignOp') eachExpr(compoundValue(s), visit);
      else eachStmtExpr(s, (e) => eachExpr(e, visit), see);
    };
    fn.body.forEach(see);
    for (const hit of orders.get(fn.name) ?? []) add(hit, fn.name);
  }
  return [...rows.values()].map(({ hit, count, where }) => ({ ...hit, count, where: [...where] }));
}
