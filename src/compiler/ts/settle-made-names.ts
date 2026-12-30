// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import {
  isHeldName,
  isMadeName,
  madeHint,
  madeKey,
  shownName,
} from '../../core/ir/marked-names.js';
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import { inlinedScopesOf, scopedNamesOf, setScopedNames } from '../../core/ir/scoped-names.js';
import { renamedDecl, shownNameOf } from '../../core/ir/shown-name.js';
import { eachExpr, eachStmtExpr, mapChildren, mapStmtExpr } from '../../core/ir/visit.js';
import { namesVisibleIn } from '../../core/passes/fresh-names.js';
import { namesIn } from './function-values/cells/index-names.js';
import { kernelSourceNames } from './kernel-loops.js';
import { renameInlined } from './lower/kernel-scoped-names.js';
import { withRenamedTemps } from './sequence/moved.js';

type Spelling = ReadonlyMap<string, string>;

export function settleMadeNames(module: ModuleDecl, reserved: Iterable<string>): void {
  const elsewhere = [...reserved];
  for (const f of module.funcs) {
    const spelled = spellingsOf(module, f, elsewhere);
    if (spelled.size > 0) renameWithin(f, spelled);
  }
  assertNoMadeName(module.funcs);
}

export function renameWithin(f: FuncDecl, spelled: Spelling): void {
  rewrite(f, spelled);
  renameRecords(f, spelled);
}

function spellingsOf(module: ModuleDecl, f: FuncDecl, reserved: readonly string[]): Spelling {
  const visible = namesVisibleIn(module, f);
  for (const name of namesIn(f)) if (isMadeName(name)) visible.add(name);
  const spelled = new Map<string, string>();
  const held = [...visible].filter(isHeldName);
  const used = held.length === 0 ? visible : namesIn(f);
  for (const name of held) if (!used.has(madeHint(name))) spelled.set(name, madeHint(name));
  const made = [...visible]
    .filter((name) => isMadeName(name) && !spelled.has(name))
    .sort((a, b) => madeKey(a) - madeKey(b));
  if (made.length === 0) return spelled;
  const taken = new Set([...visible, ...reserved]);
  for (const name of made) {
    const hint = madeHint(name);
    let free = hint;
    for (let n = 1; taken.has(free); n++) free = `${hint}_${n}`;
    taken.add(free);
    spelled.set(name, free);
  }
  return spelled;
}

function rewrite(f: FuncDecl, spelled: Spelling): void {
  const named = (name: string): string => spelled.get(name) ?? name;
  const expr = (e: Expr): Expr => {
    if (e.op !== 'varref' && e.op !== 'param')
      return withRenamedTemps(mapChildren(e, expr), spelled);
    return spelled.has(e.name) ? { ...e, name: named(e.name) } : e;
  };
  const stmt = (s: Stmt): Stmt => {
    const t = withRenamedTemps(mapStmtExpr(s, expr, stmt), spelled);
    if (t.s === 'let' || t.s === 'var') return { ...t, name: named(t.name) };
    if (t.s !== 'for' || t.counted === undefined) return t;
    return { ...t, counted: { ...t.counted, name: named(t.counted.name) } };
  };
  Object.assign(f, {
    params: f.params.map((p) =>
      shownNameOf(p) === p.name ? { ...p, name: named(p.name) } : renamedDecl(p, named(p.name)),
    ),
    body: f.body.map(stmt),
  });
}

function renameRecords(f: FuncDecl, spelled: Spelling): void {
  const named = (name: string): string => spelled.get(name) ?? name;
  const scoped = scopedNamesOf(f);
  if (scoped !== undefined)
    setScopedNames(
      f,
      scoped.map((n) => (n.ir === undefined ? n : { ...n, ir: named(n.ir) })),
    );
  for (const [from, to] of spelled) renameInlined(inlinedScopesOf(f), from, to);
  const source = kernelSourceNames.get(f);
  if (source !== undefined)
    kernelSourceNames.set(f, {
      ...source,
      locals: new Map([...source.locals].map(([ir, shown]) => [named(ir), shownName(shown)])),
    });
}

function assertNoMadeName(funcs: readonly FuncDecl[]): void {
  const check = (name: string, f: FuncDecl): void => {
    if (isMadeName(name))
      throw new Error(`settleMadeNames left a compiler-made name in "${f.name}".`);
  };
  for (const f of funcs) {
    for (const p of f.params) check(p.name, f);
    const stmt = (s: Stmt): void => {
      if (s.s === 'let' || s.s === 'var') check(s.name, f);
      if (s.s === 'for' && s.counted !== undefined) check(s.counted.name, f);
      eachStmtExpr(
        s,
        (e) =>
          eachExpr(e, (x) => {
            if (x.op === 'varref' || x.op === 'param') check(x.name, f);
          }),
        stmt,
      );
    };
    f.body.forEach(stmt);
  }
}
