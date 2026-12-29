// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import { stageOf, type FuncDecl, type ModuleDecl } from '../../core/ir/nodes.js';
import { structsWithHandles } from '../../core/passes/caller-memory.js';
import { keepsHandle } from '../../core/passes/held-handles.js';
import { bodyHasRaw } from '../../core/passes/opt/expr-utils/statements.js';
import { irEqual, optimizeAt } from '../../core/passes/opt/optimize.js';
import { specializeAndInline } from '../../core/passes/specialize-and-inline.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { canonicalHandles } from './lower/canonical-handles.js';
import { refuseHeldHandles } from './lower/chosen-handles.js';

const MOST_ROUNDS = 8;

const reachedFrom = (m: ModuleDecl, roots: readonly FuncDecl[]): FuncDecl[] => {
  const { fns } = reachFrom(m, roots);
  return m.funcs.filter((f) => fns.has(f.name));
};

function withoutHandleValues(m: ModuleDecl, keeps: (f: FuncDecl) => boolean): ModuleDecl {
  let plain = optimizeAt(specializeAndInline(m), 'O2');
  for (let round = 0; round < MOST_ROUNDS && plain.funcs.some(keeps); round++) {
    const funcs = plain.funcs.map((f) => ({ ...f }));
    canonicalHandles(funcs, { structs: m.structs }, () => {});
    if (irEqual(funcs, plain.funcs)) return plain;
    plain = optimizeAt(specializeAndInline({ ...plain, funcs }), 'O2');
  }
  return plain;
}

const isSame = (a: FuncDecl, b: FuncDecl): boolean =>
  a.params.length === b.params.length && a.params.every((p, i) => p.name === b.params[i]!.name);

export function settleHandles(
  sourceFile: SourceFile,
  m: ModuleDecl,
  funcs: FuncDecl[],
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (diagnostics.some((d) => d.category === 'error')) return;
  const holders = structsWithHandles(m.structs);
  const keeps = (f: FuncDecl): boolean => !bodyHasRaw(f.body) && keepsHandle(f, holders);
  const held = new Set(m.funcs.filter(keeps));
  if (held.size === 0) return;
  const reachesHeld = new Set(m.funcs.filter((f) => reachedFrom(m, [f]).some((g) => held.has(g))));
  for (const entry of m.funcs.filter((f) => stageOf(f) !== undefined)) {
    if (!reachesHeld.has(entry)) continue;
    const reached = reachedFrom(m, [entry]);
    const plain = withoutHandleValues({ ...m, funcs: reached }, keeps);
    const written = reachedFrom(
      plain,
      plain.funcs.filter((f) => f.name === entry.name),
    );
    if (written.some(keeps))
      refuseHeldHandles(sourceFile, m, { entries: [entry], reached }, diagnostics);
    else adopt(written, funcs, reachesHeld);
  }
}

function adopt(
  written: readonly FuncDecl[],
  funcs: FuncDecl[],
  replaced: ReadonlySet<FuncDecl>,
): void {
  for (const f of written) {
    const known = funcs.find((g) => g.name === f.name);
    if (known === undefined) funcs.push(f);
    else if (!isSame(known, f)) throw new Error(`Two functions are named "${f.name}".`);
    else if (replaced.has(known)) Object.assign(known, { body: f.body });
  }
}
