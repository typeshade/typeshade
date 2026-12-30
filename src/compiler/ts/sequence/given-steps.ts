import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';
import { i32T } from '../../../core/ir/types.js';
import { readsAny, stmtWriteNames, writesIn, type Fn } from './writes.js';

type Index = Extract<Expr, { op: 'index' }>;
export type GivenStep = Extract<Expr, { op: 'member' }> | Index;
export type GivenPath = readonly GivenStep[];

const UNKNOWN: Expr = { op: 'varref', type: i32T, name: '*' };

export const stepText = (s: GivenStep): string => {
  if (s.op === 'member') return `.${s.field}`;
  if (s.idx.op === 'lit') return `[${String(s.idx.value)}]`;
  return s.idx.op === 'varref' || s.idx.op === 'param' ? `[${s.idx.name}]` : '[*]';
};

export const pathText = (path: GivenPath): string => path.map(stepText).join('');

export const partIn = (object: Expr, path: GivenPath): Expr =>
  path.reduce<Expr>((base, s) => ({ ...s, base }), object);

const isFixed = (s: GivenStep): boolean => s.op === 'member' || s.idx.op === 'lit';

export function stepOutOf(s: GivenStep, f: FuncDecl, changed: ReadonlySet<string>): GivenStep {
  if (isFixed(s) || s.op === 'member') return s;
  const { idx } = s;
  const isGiven =
    idx.op === 'param' && !changed.has(idx.name) && f.params.some((p) => p.name === idx.name);
  return isGiven ? s : { ...s, idx: UNKNOWN };
}

export const pathAtCall = (
  path: GivenPath,
  args: readonly Expr[],
  callee: FuncDecl | undefined,
): GivenPath =>
  path.map((s) => {
    if (s.op === 'member' || s.idx.op !== 'param') return s;
    const { name } = s.idx;
    const at = callee?.params.findIndex((p) => p.name === name) ?? -1;
    return { ...s, idx: args[at] ?? UNKNOWN };
  });

export const armsOf = (e: Extract<Expr, { op: 'select' | 'matchExpr' }>): readonly Expr[] =>
  e.op === 'select' ? [e.ifTrue, e.ifFalse] : [...e.cases.map(([, value]) => value), e.default];

export function isSteadyStep(s: GivenStep, run: readonly Expr[], fn: Fn): boolean {
  if (isFixed(s) || s.op === 'member') return true;
  const { idx } = s;
  if (idx === UNKNOWN || (idx.op !== 'varref' && idx.op !== 'param')) return false;
  if (fn.pending.has(idx.name)) return false;
  return (
    !run.some((e) => readsAny(idx, writesIn(e, fn), fn)) &&
    ![...fn.pending.values()].some(({ statements }) =>
      statements.some((s) => readsAny(idx, stmtWriteNames(s, fn), fn)),
    )
  );
}
