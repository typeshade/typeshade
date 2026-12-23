// Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../../../core/ir/visit.js';
import { isKnownIntrinsic } from '../../../../core/intrinsics.js';
import { EFFECTFUL_INTRINSICS } from '../../../../core/passes/effects.js';
import type { LoweringScope } from '../../context.js';
import { emittedCallee } from '../../emitted-callee.js';
import { isObjectType } from '../../new-object.js';
import { rootName } from '../../place-chain.js';
import type { IsShared } from './shared.js';

export interface Effects {
  readonly reads: ReadonlySet<string>;
  readonly writes: ReadonlySet<string>;
  readonly touchesShared: boolean;
  readonly writesShared: boolean;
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

type Call = Extract<Expr, { op: 'call' }>;

export function argumentStays(call: Expr, i: number, scope: LoweringScope): boolean {
  if (call.op !== 'call') return false;
  const callee = emittedCallee(scope, call.fn) ?? call.declRef;
  if (callee === undefined) return i === 0 && EFFECTFUL_INTRINSICS.has(call.fn);
  return callee.params[i]?.mode === 'inout' || i < scope.capturesOf(callee.name).length;
}

const isPureCall = (call: Call, scope: LoweringScope): boolean =>
  call.declRef === undefined &&
  isKnownIntrinsic(call.fn) &&
  !EFFECTFUL_INTRINSICS.has(call.fn) &&
  emittedCallee(scope, call.fn) === undefined;

class Reader implements Effects {
  readonly reads = new Set<string>();
  readonly writes = new Set<string>();
  touchesShared = false;
  writesShared = false;

  constructor(
    private readonly scope: LoweringScope,
    private readonly isShared: IsShared,
  ) {}

  readonly expr = (e: Expr): void => eachExpr(e, (x) => this.node(x));

  readonly stmt = (s: Stmt): void => {
    if (this.leavesOnlyLocals(s)) eachStmtExpr(s, this.expr, this.stmt);
    else this.anything();
  };

  private anything(): void {
    this.touchesShared = true;
    this.writesShared = true;
  }

  private write(place: Expr): void {
    const name = rootName(place);
    if (name === undefined || this.isShared(name)) this.anything();
    if (name !== undefined) this.writes.add(name);
  }

  private leavesOnlyLocals(s: Stmt): boolean {
    switch (s.s) {
      case 'let':
      case 'var':
        this.writes.add(s.name);
        return true;
      case 'assign':
      case 'assignOp':
        this.write(s.target);
        return true;
      case 'if':
      case 'for':
      case 'switch':
      case 'call':
        return true;
      case 'return':
      case 'break':
      case 'continue':
      case 'discard':
      case 'placeholder':
      case 'raw':
        return false;
    }
  }

  private node(e: Expr): void {
    switch (e.op) {
      case 'lit':
      case 'constref':
      case 'overrideref':
      case 'binop':
      case 'unop':
      case 'compare':
      case 'logical':
      case 'member':
      case 'construct':
      case 'select':
      case 'index':
      case 'matchExpr':
        return;
      case 'externref':
        this.touchesShared = true;
        return;
      case 'param':
      case 'varref':
        this.reads.add(e.name);
        if (this.isShared(e.name)) this.touchesShared = true;
        return;
      case 'call':
        if (!isPureCall(e, this.scope)) this.anything();
        e.args.forEach((arg, i) => argumentStays(e, i, this.scope) && this.write(arg));
        return;
      default:
        e satisfies never;
        this.anything();
    }
  }
}

export function effectsOf(at: Stmt | Expr, scope: LoweringScope, isShared: IsShared): Effects {
  const reader = new Reader(scope, isShared);
  if ('s' in at) reader.stmt(at);
  else reader.expr(at);
  return reader;
}

const meet = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => {
  for (const name of a) if (b.has(name)) return true;
  return false;
};

export const overtakes = (ran: Effects, waits: Effects): boolean =>
  meet(ran.writes, waits.reads) ||
  meet(waits.writes, ran.reads) ||
  meet(waits.writes, ran.writes) ||
  (waits.writesShared && ran.touchesShared) ||
  (ran.writesShared && waits.touchesShared);
