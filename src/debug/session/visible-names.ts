// Implements: Rule 3.2
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { StepFrame } from '../../core/debug/interp.js';
import type { ShaderType, Stmt } from '../../core/ir/index.js';
import {
  inlinedScopeOf,
  inlinedScopesOf,
  scopedNamesOf,
  type InlinedScope,
  type ScopedName,
} from '../../core/ir/scoped-names.js';
import type { SourceSpan } from '../../core/ir/span.js';

export interface VisibleNames {
  readonly locals: Map<string, CpuValue>;
  readonly localTypes: Map<string, ShaderType>;
  readonly stubbedLocals: Set<string>;
  readonly hidden: ReadonlySet<string>;
}

interface Bound {
  readonly name: ScopedName;
  readonly declared: boolean;
}

type Scope = Map<string, Bound>;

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
  const current = frame.current;
  const view = (
    scope: InlinedScope | undefined,
    point: SourceSpan,
    reached: SourceSpan,
    stmt?: Stmt,
  ): Scope => {
    if (scope === undefined) return resolve(table, point, reached, new Map(), stmt);
    const { lexical } = scope;
    const outer =
      lexical === undefined ? new Map() : view(lexical.scope, scope.span, lexical.site.span);
    hideOthers(scope.around, scope.span, outer);
    return resolve(scope.names, point, reached, outer, stmt);
  };
  const found = [...view(current && inlinedScopeOf(current), at, at, current).values()];
  const declared = found.filter((b) => b.declared).map((b) => b.name);
  const scoped = found.map((b) => b.name);
  const tabled = everyName(table, inlinedScopesOf(frame.decl!));
  const locals = renamed(frame.env, declared, tabled, bindings);
  const localTypes = renamed(frame.types, scoped, tabled, Object.fromEntries(bindingTypes));
  const stubbedLocals = new Set([...frame.stubbed].filter((n) => !tabled.has(n)));
  for (const n of declared)
    if (n.ir !== undefined && frame.stubbed.has(n.ir)) stubbedLocals.add(n.source);
  const hidden = new Set(scoped.map((n) => n.source).filter((n) => !localTypes.has(n)));
  return { locals, localTypes, stubbedLocals, hidden };
}

function resolve(
  table: readonly ScopedName[],
  point: SourceSpan,
  reached: SourceSpan,
  outer: Scope,
  stmt: Stmt | undefined,
): Scope {
  const inner = new Map<string, ScopedName>();
  for (const n of table) {
    if (!contains(n.span, point)) continue;
    const best = inner.get(n.source);
    if (best === undefined || n.span.length < best.span.length) inner.set(n.source, n);
  }
  for (const [source, name] of inner)
    outer.set(source, { name, declared: ran(name, reached, stmt) });
  return outer;
}

function hideOthers(around: readonly ScopedName[], written: SourceSpan, seen: Scope): void {
  for (const [source, { name }] of resolve(around, written, written, new Map(), undefined)) {
    const held = seen.get(source)?.name.span;
    if (held === undefined || !sameRegion(held, name.span))
      seen.set(source, { name, declared: false });
  }
}

const sameRegion = (a: SourceSpan, b: SourceSpan): boolean =>
  a.file === b.file && a.start === b.start && a.length === b.length;

function ran(n: ScopedName, reached: SourceSpan, stmt: Stmt | undefined): boolean {
  if (n.clause !== undefined && !contains(n.clause, reached)) return false;
  if (n.nameSpan === undefined || reached.start >= n.nameSpan.start + n.nameSpan.length)
    return true;
  if (stmt?.s !== 'for' || n.span.start !== reached.start) return false;
  const { init } = stmt;
  return !((init.s === 'let' || init.s === 'var') && init.name === n.ir);
}

const contains = (region: SourceSpan, at: SourceSpan): boolean =>
  region.file === at.file && region.start <= at.start && at.start < region.start + region.length;

function everyName(table: readonly ScopedName[], inlined: readonly InlinedScope[]): Set<string> {
  const out = new Set<string>();
  const add = (n: ScopedName): void => {
    out.add(n.source);
    if (n.ir !== undefined) out.add(n.ir);
  };
  table.forEach(add);
  for (const scope of inlined) {
    scope.names.forEach(add);
    scope.around.forEach(add);
    for (const ir of scope.passed) out.add(ir);
  }
  return out;
}

function renamed<T>(
  held: ReadonlyMap<string, T>,
  names: readonly ScopedName[],
  tabled: ReadonlySet<string>,
  module: Readonly<Record<string, T>>,
): Map<string, T> {
  const sources = new Map<string, string[]>();
  for (const { ir, source } of names) {
    if (ir === undefined) continue;
    const same = sources.get(ir);
    if (same === undefined) sources.set(ir, [source]);
    else same.push(source);
  }
  const out = new Map<string, T>();
  for (const [ir, value] of held) {
    if (!tabled.has(ir)) out.set(ir, value);
    for (const source of sources.get(ir) ?? []) out.set(source, value);
  }
  for (const [ir, all] of sources)
    if (!held.has(ir) && Object.hasOwn(module, ir))
      for (const source of all) out.set(source, module[ir]!);
  return out;
}
