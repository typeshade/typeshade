// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { EFFECTFUL_INTRINSICS } from '../../../../core/passes/effects.js';
import type { LoweringScope } from '../../context.js';
import { emittedCallee } from '../../emitted-callee.js';
import { isObjectType } from '../../new-object.js';
import { rootName } from '../../place-chain.js';

export interface Effects {
  readonly reads: ReadonlySet<string>;
  readonly writes: ReadonlySet<string>;
  readonly calls: boolean;
  readonly state: boolean;
}

const HANDLES: ReadonlySet<string> = new Set([
  'texture',
  'storage-texture',
  'depth-texture',
  'sampler',
  'sampler-comparison',
  'atomic',
]);

export const isValue = (e: Expr): boolean =>
  e.type.kind !== 'array' && !isObjectType(e.type) && !HANDLES.has(e.type.kind);

export function argumentStays(call: Expr, i: number, scope: LoweringScope): boolean {
  if (call.op !== 'call') return false;
  const callee = emittedCallee(scope, call.fn) ?? call.declRef;
  if (callee === undefined) return i === 0 && EFFECTFUL_INTRINSICS.has(call.fn);
  return callee.params[i]?.mode === 'inout' || i < scope.capturesOf(callee.name).length;
}

export function effectsOf(at: Stmt | Expr, scope: LoweringScope): Effects {
  const reads = new Set<string>();
  const writes = new Set<string>();
  let calls = false;
  let state = false;
  const write = (place: Expr): void => {
    const name = rootName(place);
    if (name !== undefined) writes.add(name);
  };
  const visit = (e: Expr): void => {
    if (e.op === 'varref' || e.op === 'param') {
      reads.add(e.name);
      const held = scope.resolveIr(e.name);
      state ||= held?.kind === 'modvar' || (held?.kind === 'binding' && held.mutable);
    }
    if (e.op !== 'call') return;
    calls ||=
      e.declRef !== undefined ||
      emittedCallee(scope, e.fn) !== undefined ||
      EFFECTFUL_INTRINSICS.has(e.fn);
    e.args.forEach((arg, i) => argumentStays(e, i, scope) && write(arg));
  };
  const run = (s: Stmt): void => {
    if (s.s === 'let' || s.s === 'var') writes.add(s.name);
    if (s.s === 'assign' || s.s === 'assignOp') write(s.target);
    eachStmtExpr(s, (e) => eachExpr(e, visit), run);
  };
  if ('s' in at) run(at);
  else eachExpr(at, visit);
  return { reads, writes, calls, state };
}

const meet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  for (const name of a) if (b.has(name)) return true;
  return false;
};

export const overtakes = (ran: Effects, waits: Effects): boolean =>
  meet(ran.writes, waits.reads) ||
  meet(waits.writes, ran.reads) ||
  meet(waits.writes, ran.writes) ||
  (waits.calls && (ran.calls || ran.state)) ||
  (ran.calls && waits.state);
