import type { Expr, FuncDecl, Stmt } from '../../ir/nodes.js';
import { isHostCall } from '../../ir/host-functions.js';
import { DERIVATIVE_INTRINSICS } from '../../intrinsics.js';
import { eachOperand } from '../access.js';
import { pickedBySelect } from './flow.js';
import { choosesArmLate, type HostCallers } from '../host-calls.js';
import { targetIndices } from './places.js';
import { targetRoot } from '../opt/expr-utils/roots.js';
import { NONE, covers, union } from './taint.js';
import type { Effects, NonUniformSource, Taint } from './types.js';

type Values = Map<string, Taint>;
type Call = Extract<Expr, { op: 'call' }>;

interface Reached {
  readonly values: Values;
  readonly control: Taint;
}

interface Exits {
  readonly breaks: Reached[];
  readonly continues: Reached[];
}

function merged(all: readonly Values[]): Values {
  const out: Values = new Map();
  for (const values of all)
    for (const [name, t] of values) {
      const prior = out.get(name);
      out.set(name, prior === undefined || prior === t ? t : union(prior, t));
    }
  return out;
}

function leaves(stmts: readonly Stmt[], jumps: ReadonlySet<Stmt['s']>): boolean {
  const without = (...names: Stmt['s'][]): Set<Stmt['s']> =>
    new Set([...jumps].filter((j) => !names.includes(j)));
  return stmts.some((s) => {
    if (jumps.has(s.s)) return true;
    if (s.s === 'if')
      return s.arms.some((a) => leaves(a.body, jumps)) || leaves(s.elseBody ?? [], jumps);
    if (s.s === 'for') return leaves(s.body, without('break', 'continue'));
    if (s.s !== 'switch') return false;
    const inner = without('break');
    return s.cases.some((c) => leaves(c.body, inner)) || leaves(s.defaultBody ?? [], inner);
  });
}

const ANY_JUMP: ReadonlySet<Stmt['s']> = new Set(['return', 'break', 'continue']);
const OUT_OF_SWITCH: ReadonlySet<Stmt['s']> = new Set(['return', 'continue']);
const OUT_OF_LOOP: ReadonlySet<Stmt['s']> = new Set(['return']);

export function effectsOf(
  f: FuncDecl,
  placed: ReadonlySet<number>,
  callee: (call: Call, places: ReadonlySet<string>) => Effects | undefined,
  sourceOf: (name: string) => NonUniformSource | undefined,
  hostFns: ReadonlySet<string>,
  callers: HostCallers,
): Effects {
  let result = NONE;
  const objects = new Map<number, Taint>();
  const places = new Set(
    f.params.filter((p, i) => p.mode === 'inout' || placed.has(i)).map((p) => p.name),
  );

  const evaluate = (e: Expr, at: Reached): Taint => {
    if (e.op === 'param' || e.op === 'varref') {
      const nonUniform = e.op === 'varref' ? sourceOf(e.name) : undefined;
      return nonUniform === undefined
        ? (at.values.get(e.name) ?? NONE)
        : { params: new Set(), nonUniform };
    }
    if (e.op === 'logical') {
      const a = evaluate(e.a, at);
      return union(a, evaluate(e.b, { ...at, control: union(at.control, a) }));
    }
    if (e.op === 'select') {
      const cond = evaluate(e.cond, at);
      const branches = !pickedBySelect(e.type) || choosesArmLate(e, callers);
      const arms = branches ? { ...at, control: union(at.control, cond) } : at;
      return union(cond, evaluate(e.ifTrue, arms), evaluate(e.ifFalse, arms));
    }
    if (e.op === 'call') {
      const summary = callee(e, places);
      if (summary !== undefined) return callOf(e, summary, at);
      const builtin = e.declRef === undefined && !isHostCall(e, hostFns);
      if (builtin && e.fn === 'workgroupUniformLoad') return NONE;
      if (builtin && DERIVATIVE_INTRINSICS.has(e.fn))
        return union({ params: new Set(), nonUniform: 'derivative' });
    }
    const parts: Taint[] = [];
    eachOperand(e, (c, access) => {
      if (access !== 'length') parts.push(evaluate(c, at));
    });
    return union(...parts);
  };

  const callOf = (e: Call, summary: Effects, at: Reached): Taint => {
    const args = e.args.map((a) => evaluate(a, at));
    const reaching = (t: Taint): Taint =>
      union(
        { params: new Set(), nonUniform: t.nonUniform },
        ...[...t.params].map((i) => args[i] ?? NONE),
      );
    for (const [i, t] of summary.objects) {
      const root = e.args[i] && targetRoot(e.args[i]);
      if (root === undefined) continue;
      at.values.set(root, union(at.values.get(root) ?? NONE, reaching(t), at.control));
    }
    // Why: Tint taints an object whose pointer a call takes under non-uniform control, also when the
    // call only reads it (measured).
    for (const i of summary.inPlace) {
      const root = e.args[i] && targetRoot(e.args[i]);
      if (root === undefined || !places.has(root)) continue;
      at.values.set(root, union(at.values.get(root) ?? NONE, at.control));
    }
    return reaching(summary.result);
  };

  const store = (s: Extract<Stmt, { s: 'assign' | 'assignOp' }>, at: Reached): void => {
    const root = targetRoot(s.target);
    const whole = s.s === 'assign' && (s.target.op === 'varref' || s.target.op === 'param');
    // Why: for `o.f = call(o)` Tint reads the rest of `o` before the call writes it (measured).
    const old = whole || root === undefined ? NONE : (at.values.get(root) ?? NONE);
    const value = evaluate(s.expr, at);
    const indices = targetIndices(s.target).map((i) => evaluate(i, at));
    if (root === undefined) return;
    at.values.set(root, union(old, value, ...indices, at.control));
  };

  const leave = (values: Values): void =>
    f.params.forEach((p, i) => {
      if (p.mode === 'inout')
        objects.set(i, union(objects.get(i) ?? NONE, values.get(p.name) ?? NONE));
    });

  const branches = (
    bodies: readonly (readonly [readonly Stmt[], Reached])[],
    jumps: ReadonlySet<Stmt['s']>,
    before: Taint,
    exits: Exits,
    landed: readonly Reached[] = [],
  ): Reached | undefined => {
    const ends = bodies.map(([body, at]) => run(body, at, exits));
    const reached = [...ends.flatMap((r) => (r ? [r] : [])), ...landed];
    if (reached.length === 0) return undefined;
    const control = bodies.some(([body]) => leaves(body, jumps))
      ? union(before, ...bodies.map(([, at]) => at.control), ...reached.map((r) => r.control))
      : before;
    return { values: merged(reached.map((r) => r.values)), control };
  };

  const loop = (s: Extract<Stmt, { s: 'for' }>, before: Reached): Reached => {
    let head = run([s.init], before, { breaks: [], continues: [] }) ?? before;
    for (;;) {
      const top: Reached = { values: new Map(head.values), control: head.control };
      const cond = evaluate(s.cond, top);
      const left = new Map(top.values);
      const inner: Exits = { breaks: [], continues: [] };
      const end = run(s.body, { ...top, control: union(top.control, cond) }, inner);
      const nexts = [...(end ? [end] : []), ...inner.continues];
      const controls = nexts.map((r) => r.control);
      const update: Reached = {
        values: merged(nexts.map((r) => r.values)),
        control: union(...controls),
      };
      if (nexts.length > 0) run([s.update], update, inner);
      const next: Reached = {
        values: merged([head.values, update.values]),
        control: union(head.control, update.control),
      };
      const settled =
        covers(head.control, next.control) &&
        [...next.values].every(([name, t]) => covers(head.values.get(name) ?? NONE, t));
      if (settled) {
        const values = merged([left, ...inner.breaks.map((r) => r.values)]);
        const control = leaves(s.body, OUT_OF_LOOP)
          ? union(next.control, cond, ...inner.breaks.map((r) => r.control))
          : before.control;
        return { values, control };
      }
      head = next;
    }
  };

  const run = (stmts: readonly Stmt[], from: Reached, exits: Exits): Reached | undefined => {
    let at: Reached = from;
    for (const s of stmts) {
      switch (s.s) {
        case 'let':
          at.values.set(s.name, evaluate(s.expr, at));
          break;
        case 'var':
          at.values.set(s.name, s.init ? evaluate(s.init, at) : NONE);
          places.add(s.name);
          break;
        case 'assign':
        case 'assignOp':
          store(s, at);
          break;
        case 'call':
          evaluate(s.expr, at);
          break;
        case 'return':
          if (s.expr) result = union(result, evaluate(s.expr, at), at.control);
          leave(at.values);
          return undefined;
        case 'break':
        case 'continue':
          (s.s === 'break' ? exits.breaks : exits.continues).push(at);
          return undefined;
        case 'if': {
          let control = at.control;
          const bodies: (readonly [readonly Stmt[], Reached])[] = [];
          for (const arm of s.arms) {
            control = union(control, evaluate(arm.cond, { ...at, control }));
            bodies.push([arm.body, { values: new Map(at.values), control }]);
          }
          bodies.push([s.elseBody ?? [], { values: new Map(at.values), control }]);
          const next = branches(bodies, ANY_JUMP, at.control, exits);
          if (next === undefined) return undefined;
          at = next;
          break;
        }
        case 'for':
          at = loop(s, at);
          break;
        case 'switch': {
          const control = union(at.control, evaluate(s.scrut, at));
          const landed: Reached[] = [];
          const bodies = [...s.cases.map((c) => c.body), s.defaultBody ?? []].map(
            (body) => [body, { values: new Map(at.values), control }] as const,
          );
          const inner: Exits = { breaks: landed, continues: exits.continues };
          const next = branches(bodies, OUT_OF_SWITCH, at.control, inner, landed);
          if (next === undefined) return undefined;
          at = next;
          break;
        }
        default:
          break;
      }
    }
    return at;
  };

  const values: Values = new Map(
    f.params.map((p, i) => [p.name, { params: new Set([i]), nonUniform: undefined }]),
  );
  const end = run(f.body, { values, control: NONE }, { breaks: [], continues: [] });
  if (end !== undefined) leave(end.values);
  return { result, objects, inPlace: placed };
}
