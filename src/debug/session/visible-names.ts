// Implements: Rule 3.2
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { StepFrame } from '../../core/debug/interp.js';
import type { ShaderType, Stmt } from '../../core/ir/index.js';
import { scopedNamesOf, type ScopedName } from '../../core/ir/scoped-names.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { eachStmtExpr } from '../../core/ir/visit.js';

export interface VisibleNames {
  readonly locals: Map<string, CpuValue>;
  readonly localTypes: Map<string, ShaderType>;
  readonly stubbedLocals: Set<string>;
  readonly hidden: ReadonlySet<string>;
}

export function visibleNames(
  frame: StepFrame,
  at: SourceSpan | undefined,
  bindings: Readonly<Record<string, CpuValue>>,
  bindingTypes: ReadonlyMap<string, ShaderType>,
): VisibleNames {
  const table = frame.decl === undefined ? undefined : scopedNamesOf(frame.decl);
  if (table === undefined || at === undefined) {
    return {
      locals: new Map(frame.env),
      localTypes: new Map(frame.types),
      stubbedLocals: new Set(frame.stubbed),
      hidden: new Set(),
    };
  }
  const tabled = new Set(table.flatMap((n) => [n.source, n.ir ?? n.source]));
  const inScope = innermost(table, at, frame);
  const declared = inScope.filter(
    (n) => n.nameSpan === undefined || at.start >= n.nameSpan.start + n.nameSpan.length,
  );
  const locals = renamed(frame.env, declared, tabled, bindings);
  const localTypes = renamed(frame.types, inScope, tabled, Object.fromEntries(bindingTypes));
  const stubbedLocals = new Set([...frame.stubbed].filter((n) => !tabled.has(n)));
  for (const n of declared)
    if (n.ir !== undefined && frame.stubbed.has(n.ir)) stubbedLocals.add(n.source);
  const hidden = new Set(inScope.map((n) => n.source).filter((n) => !localTypes.has(n)));
  return { locals, localTypes, stubbedLocals, hidden };
}

function renamed<T>(
  held: ReadonlyMap<string, T>,
  names: readonly ScopedName[],
  tabled: ReadonlySet<string>,
  module: Readonly<Record<string, T>>,
): Map<string, T> {
  const out = new Map<string, T>();
  for (const [ir, value] of held) {
    if (!tabled.has(ir)) out.set(ir, value);
    for (const n of names) if (n.ir === ir) out.set(n.source, value);
  }
  for (const n of names)
    if (n.ir !== undefined && !held.has(n.ir) && Object.hasOwn(module, n.ir))
      out.set(n.source, module[n.ir]!);
  return out;
}

function innermost(table: readonly ScopedName[], at: SourceSpan, frame: StepFrame): ScopedName[] {
  const found = new Map<string, ScopedName[]>();
  for (const n of table) {
    if (!contains(n.span, at)) continue;
    const best = found.get(n.source);
    const narrower = best === undefined ? -1 : n.span.length - best[0]!.span.length;
    if (narrower < 0) found.set(n.source, [n]);
    else if (narrower === 0) best!.push(n);
  }
  return [...found.values()].map((same) => latest(same, frame));
}

const contains = (region: SourceSpan, at: SourceSpan): boolean =>
  region.file === at.file && region.start <= at.start && at.start < region.start + region.length;

function latest(same: readonly ScopedName[], frame: StepFrame): ScopedName {
  const held = same.filter((n) => n.ir !== undefined);
  if (held.length < 2) return held[0] ?? same[0]!;
  const order = declaredBefore(frame.decl?.body ?? [], frame.current);
  const rank = (n: ScopedName): number => order.get(n.ir!) ?? -1;
  return held.reduce((a, b) => (rank(b) > rank(a) ? b : a));
}

function declaredBefore(body: readonly Stmt[], current: Stmt | undefined): Map<string, number> {
  const order = new Map<string, number>();
  let reached = false;
  const visit = (s: Stmt): void => {
    reached ||= s === current;
    if (reached) return;
    if (s.s === 'let' || s.s === 'var') order.set(s.name, order.size);
    eachStmtExpr(s, () => {}, visit);
  };
  body.forEach(visit);
  return order;
}
