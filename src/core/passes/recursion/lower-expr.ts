import type { Expr, Stmt } from '../../ir/index.js';
import type { SourceSpan } from '../../ir/span.js';
import { boolT, typeKey, u32T, voidT, type ShaderType } from '../../ir/types.js';
import { CHECK_FN, stackOverflowLabels } from '../../check-message.js';
import { mapChildren } from '../../ir/visit.js';
import type { Ctx } from './context.js';
import { STACK_CAPACITY, type Field } from './frames.js';
import { callsMember, hasCallTo } from './groups.js';

type Call = Extract<Expr, { op: 'call' }>;

const u32 = (value: number): Expr => ({ op: 'lit', type: u32T, value });

const plusOne = (e: Expr): Expr => ({ op: 'binop', type: u32T, bop: '+', a: e, b: u32(1) });

export function lookup(c: Ctx, name: string): Field | undefined {
  for (let i = c.scopes.length - 1; i >= 0; i--) {
    const found = c.scopes[i]!.get(name);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function rename(e: Expr, c: Ctx, hidden?: ReadonlyMap<string, string>): Expr {
  if (e.op === 'param' || e.op === 'varref') {
    const own = hidden?.get(e.name);
    if (own !== undefined) return own === e.name ? e : { ...e, name: own };
    const field = lookup(c, e.name);
    if (field !== undefined) return c.group.frames.top(field);
  }
  return mapChildren(e, (k) => rename(k, c, hidden));
}

export function assign(target: Expr, expr: Expr): Stmt {
  return { s: 'assign', target, expr };
}

export function temp(c: Ctx, type: ShaderType): Expr {
  const { frames, temps } = c.group;
  const key = typeKey(type);
  const at = c.used.get(key) ?? 0;
  c.used.set(key, at + 1);
  const pool = temps.get(key) ?? [];
  temps.set(key, pool);
  pool[at] ??= frames.field('_rs_t', type);
  return frames.top(pool[at]!);
}

function spill(value: Expr, c: Ctx): Expr {
  if (value.op === 'lit') return value;
  const slot = temp(c, value.type);
  c.group.blocks.emit(assign(slot, value));
  return slot;
}

function overflowCheck(c: Ctx, span: SourceSpan | undefined): void {
  const { blocks, frames } = c.group;
  const full: Expr = {
    op: 'compare',
    type: boolT,
    cop: '>=',
    a: frames.spRef(),
    b: u32(STACK_CAPACITY - 1),
  };
  blocks.emit({
    s: 'call',
    expr: {
      op: 'call',
      type: voidT,
      fn: CHECK_FN,
      args: [full, u32(0)],
      labels: stackOverflowLabels(c.group.nextSite()),
      ...(span === undefined ? {} : { span }),
    },
  });
  blocks.emit({ s: 'if', arms: [{ cond: full, body: [{ s: 'return' }] }] });
}

function emitCall(call: Call, c: Ctx, wantResult: boolean): Expr {
  const { blocks, frames, members, entry, params, result } = c.group;
  const callee = members.find((m) => m.name === call.fn)!;
  const continuation = blocks.open();
  overflowCheck(c, call.span);
  blocks.emit(assign(frames.top(frames.returnPoint), u32(continuation)));
  const above = plusOne(frames.spRef());
  callee.params.forEach((_, i) => {
    blocks.emit(assign(frames.at(params.get(callee.name)![i]!, above), call.args[i]!));
  });
  blocks.emit(assign(frames.spRef(), above));
  blocks.call(entry.get(callee.name)!, continuation);
  blocks.begin(continuation);
  if (!wantResult || callee.ret.kind === 'void') return u32(0);
  const slot = temp(c, callee.ret);
  blocks.emit(assign(slot, { op: 'varref', type: callee.ret, name: result.get(callee.name)! }));
  return slot;
}

function ordered(e: Expr, c: Ctx): Expr {
  const kids: Expr[] = [];
  mapChildren(e, (k) => (kids.push(k), k));
  let last = -1;
  kids.forEach((k, i) => {
    if (hasCallTo(k, c.group.names)) last = i;
  });
  const place = e.op === 'index' || e.op === 'member';
  const lowered = kids.map((k, i) => {
    const v = lowerExpr(k, c);
    return i < last && !(place && i === 0) ? spill(v, c) : v;
  });
  let at = 0;
  return mapChildren(e, () => lowered[at++]!);
}

function conditional(e: Extract<Expr, { op: 'logical' | 'select' | 'matchExpr' }>, c: Ctx): Expr {
  const { blocks } = c.group;
  const join = blocks.open();
  if (e.op === 'logical') {
    const slot = temp(c, boolT);
    blocks.emit(assign(slot, lowerExpr(e.a, c)));
    const rhs = blocks.open();
    if (e.lop === '&&') blocks.branch(slot, rhs, join);
    else blocks.branch(slot, join, rhs);
    blocks.begin(rhs);
    blocks.emit(assign(slot, lowerExpr(e.b, c)));
    blocks.jump(join);
    blocks.begin(join);
    return slot;
  }
  const slot = temp(c, e.type);
  const arm = (value: Expr, id: number): void => {
    blocks.begin(id);
    blocks.emit(assign(slot, lowerExpr(value, c)));
    blocks.jump(join);
  };
  if (e.op === 'select') {
    const yes = blocks.open();
    const no = blocks.open();
    blocks.branch(lowerExpr(e.cond, c), yes, no);
    arm(e.ifTrue, yes);
    arm(e.ifFalse, no);
  } else {
    const scrut = lowerExpr(e.scrutinee, c);
    const ids = e.cases.map(() => blocks.open());
    const other = blocks.open();
    blocks.select(
      scrut,
      e.cases.map(([n], i) => ({ values: [n], to: ids[i]! })),
      other,
    );
    e.cases.forEach(([, v], i) => arm(v, ids[i]!));
    arm(e.default, other);
  }
  blocks.begin(join);
  return slot;
}

export function lowerExpr(e: Expr, c: Ctx): Expr {
  if (!hasCallTo(e, c.group.names)) return rename(e, c);
  switch (e.op) {
    case 'call':
      return callsMember(e, c.group.names)
        ? emitCall(ordered(e, c) as Call, c, true)
        : ordered(e, c);
    case 'logical':
    case 'select':
    case 'matchExpr':
      return conditional(e, c);
    default:
      return ordered(e, c);
  }
}

export function lowerCallStatement(e: Expr, c: Ctx): Expr | undefined {
  if (callsMember(e, c.group.names)) {
    emitCall(ordered(e, c) as Call, c, false);
    return undefined;
  }
  return lowerExpr(e, c);
}
