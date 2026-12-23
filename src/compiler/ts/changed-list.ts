import type { SourceFile } from 'typescript/ast'; // Implements: Rule 7.9 (docs/language-design.md; traced in reqs/).
import type { Expr, FuncDecl, ModuleDecl, Stmt } from '../../core/ir/nodes.js';
import { eachExpr, eachStmtExpr } from '../../core/ir/visit.js';
import { callWrites, fnWrites } from '../../core/passes/effects.js';
import { TS_CODES } from './codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from './diagnostic.js';
import { movedTempOf, runsFirst } from './sequence/moved.js';
import { isListCopy, rootName, rootsOf, storesInto } from './lower/statement/list-source.js';

type Store = Extract<Stmt, { s: 'assign' }>;

function storesOf(copy: string, after: readonly Stmt[]): Store[] {
  const stores: Store[] = [];
  for (const s of after) {
    if (s.s !== 'assign' || s.expr.op !== 'index' || rootName(s.expr) !== copy) break;
    stores.push(s);
  }
  return stores;
}

type MovedOf = ReadonlyMap<string, readonly Stmt[]>;

function movedIn(block: readonly Stmt[]): MovedOf {
  const moved = new Map<string, Stmt[]>();
  for (const s of block) {
    const name = movedTempOf(s);
    if (name !== undefined) moved.set(name, [...(moved.get(name) ?? []), s]);
  }
  return moved;
}

function eachRun(e: Expr, moved: MovedOf, visit: (x: Expr) => void): void {
  const seen = new Set<string>();
  const inStmt = (s: Stmt): void => eachStmtExpr(s, inExpr, inStmt);
  const run = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    moved.get(name)?.forEach(inStmt);
  };
  const inExpr = (root: Expr): void =>
    eachExpr(root, (x) => {
      runsFirst(x).forEach(run);
      if (x.op === 'varref') run(x.name);
      visit(x);
    });
  inExpr(e);
}

function eachBlock(body: readonly Stmt[], visit: (block: readonly Stmt[]) => void): void {
  visit(body);
  for (const s of body) {
    if (s.s === 'if') for (const a of s.arms) eachBlock(a.body, visit);
    if (s.s === 'if') eachBlock(s.elseBody ?? [], visit);
    if (s.s === 'for') eachBlock(s.body, visit);
    if (s.s === 'switch') for (const c of s.cases) eachBlock(c.body, visit);
    if (s.s === 'switch') eachBlock(s.defaultBody ?? [], visit);
  }
}

function reachesElement(e: Expr): boolean {
  if (e.op === 'member') return reachesElement(e.base);
  return e.op === 'index';
}

function writersOfElements(m: ModuleDecl): ReadonlySet<string> {
  const callees = new Map<string, Set<string>>();
  const writers = new Set<string>();
  const step = (f: FuncDecl, s: Stmt): void => {
    if ((s.s === 'assign' || s.s === 'assignOp') && reachesElement(s.target)) writers.add(f.name);
    eachStmtExpr(
      s,
      (e) => eachExpr(e, (x) => x.op === 'call' && callees.get(f.name)!.add(x.fn)),
      (b) => step(f, b),
    );
  };
  for (const f of m.funcs) {
    callees.set(f.name, new Set());
    f.body.forEach((s) => step(f, s));
  }
  for (let size = -1; size !== writers.size;) {
    size = writers.size;
    for (const [name, called] of callees)
      if ([...called].some((c) => writers.has(c))) writers.add(name);
  }
  return writers;
}

export function refuseChangedLists(
  m: ModuleDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const writes = fnWrites(m);
  let writers: ReadonlySet<string> | undefined;
  const changes = (place: Expr, roots: readonly string[], moved: MovedOf): boolean => {
    let found = false;
    eachRun(place, moved, (x) => {
      if (x.op !== 'call' || ![...callWrites(x, writes)].some((n) => roots.includes(n))) return;
      writers ??= writersOfElements(m);
      if (writers.has(x.fn)) found = true;
    });
    return found;
  };
  const check = (block: readonly Stmt[]): void => {
    const moved = movedIn(block);
    for (const [i, s] of block.entries()) {
      if (s.s !== 'let' || !isListCopy(s)) continue;
      const roots = rootsOf(s.expr);
      const stores = storesOf(s.name, block.slice(i + 1));
      const last = stores.at(-1);
      const byCall = stores.find((t) => changes(t.target, roots, moved));
      const byStore = stores.slice(0, -1).some((t) => storesInto(t.target, s.expr));
      const at = byCall ?? (byStore ? stores.find((t) => hasCall(t.target, moved)) : undefined);
      if (at === undefined || last === undefined) continue;
      const span = at.span;
      const text = span && sourceFile.text.slice(span.start, span.start + span.length);
      const message =
        `This list assignment may change its list while it stores the elements, and ` +
        `${text === undefined ? 'a place' : `"${text}"`} runs a call. TypeScript reads each ` +
        `element of the list just before it stores it, which is not supported yet with such a ` +
        `call. Write one assignment for each place instead, in their order, and read the element of ` +
        `the list in it.`;
      diagnostics.push(
        diagnosticAtSpan(sourceFile, span, undefined, message, TS_CODES.UNSUPPORTED),
      );
    }
  };
  for (const f of m.funcs) eachBlock(f.body, check);
}

function hasCall(e: Expr, moved: MovedOf): boolean {
  let found = false;
  eachRun(e, moved, (x) => {
    if (x.op === 'call' && x.declRef !== undefined) found = true;
  });
  return found;
}
