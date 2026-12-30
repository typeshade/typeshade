// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import { chosenHandle } from './canonical-handles/mark.js';
import type { Expr, FuncDecl, Stmt, StructDecl } from '../../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../../core/ir/visit.js';
import { isMemoryName } from '../../../core/passes/caller-memory.js';
import { MovedReads } from '../sequence/moved-reads.js';
import { bodyHasRaw } from '../../../core/passes/opt/expr-utils/statements.js';
import { MANY, type Root } from './canonical-handles/flow.js';
import { HandleTypes, type Steps } from './canonical-handles/parts.js';
import { HandleRoots } from './canonical-handles/resolve.js';
import { type ModuleNames, uncoverModuleNames } from './canonical-handles/shadowing.js';
import { withoutUnusedHolders } from './canonical-handles/unused.js';
import { KernelAccess } from './kernel-access.js';

export type NamesKept = (f: FuncDecl, roots: ReadonlyMap<string, string>) => void;

const isName = (e: Expr): boolean => e.op === 'varref' || e.op === 'param' || e.op === 'constref';

function hasHandleValue(f: FuncDecl, types: HandleTypes): boolean {
  let found = false;
  const visit = (s: Stmt): void => {
    if (s.s === 'let') found ||= types.holds(s.expr.type);
    if (s.s === 'var') found ||= types.holds(s.type);
    eachStmtExpr(
      s,
      (e) =>
        eachExpr(e, (x) => {
          found ||= !isName(x) && types.holds(x.type);
        }),
      visit,
    );
  };
  f.body.forEach(visit);
  return found;
}

class CanonicalHandles {
  private readonly roots = new Map<FuncDecl, HandleRoots | undefined>();
  private readonly access = new KernelAccess();
  private readonly byName: ReadonlyMap<string, FuncDecl>;

  constructor(
    funcs: readonly FuncDecl[],
    private readonly types: HandleTypes,
  ) {
    this.byName = new Map(funcs.map((f) => [f.name, f]));
  }

  rewrite(f: FuncDecl, onNames: NamesKept): void {
    const roots = this.rootsIn(f);
    if (roots === undefined || !hasHandleValue(f, this.types)) return;
    const names = new Map<string, string>();
    const moved = new MovedReads(f.body);
    const read = (e: Expr): Expr => {
      if (!isMemoryName(e.type)) return mapChildren(e, read);
      const isLocal = e.op === 'varref' && roots.isLocal(e.name);
      if (isName(e) && !isLocal) return e;
      const root = roots.rootOf(e);
      if (isLocal) {
        if (root === undefined) return chosenHandle(e);
        names.set(e.name, root.name);
        return moved.keptBy({ ...e, op: root.op, name: root.name } as Expr, e);
      }
      return root !== undefined && this.isQuiet(e)
        ? moved.keptBy({ op: root.op, type: root.type, name: root.name } as Expr, e)
        : mapChildren(e, read);
    };
    const place = (e: Expr): Expr => {
      if (e.op === 'member') return { ...e, base: place(e.base) };
      return e.op === 'index' ? { ...e, base: place(e.base), idx: read(e.idx) } : e;
    };
    const rewrite = (s: Stmt): Stmt =>
      s.s === 'assign'
        ? { ...s, target: place(s.target), expr: read(s.expr) }
        : mapStmtExpr(s, read, rewrite);
    const body = withoutUnusedHolders(
      f.body.map(rewrite),
      (name) => roots.isLocal(name),
      (e) => this.isQuiet(e),
    );
    Object.assign(f, { body });
    if (names.size > 0) onNames(f, names);
  }

  private rootsIn(f: FuncDecl): HandleRoots | undefined {
    if (!this.roots.has(f)) {
      this.roots.set(f, undefined);
      if (!bodyHasRaw(f.body))
        this.roots.set(
          f,
          new HandleRoots(f, this.types, {
            of: (x) => this.byName.get(x.fn) ?? x.declRef,
            resultOf: (callee, part) => this.resultOf(callee, part),
          }),
        );
    }
    return this.roots.get(f);
  }

  private resultOf(f: FuncDecl, part: Steps): Root {
    return this.rootsIn(f)?.resultOf(part) ?? MANY;
  }

  private isQuiet(expr: Expr): boolean {
    return this.access.ofStatement({ s: 'return', expr }).writes.length === 0;
  }
}

export function canonicalHandles(
  funcs: FuncDecl[],
  { structs, names }: { structs: readonly StructDecl[]; names?: ModuleNames },
  onNames: NamesKept,
): void {
  const types = new HandleTypes(structs);
  if (names !== undefined) for (const f of funcs) uncoverModuleNames(f, names, types);
  const canonical = new CanonicalHandles(funcs, types);
  for (const f of funcs) canonical.rewrite(f, onNames);
}
