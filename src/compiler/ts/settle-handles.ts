// Implements: Rule 8.8 (docs/language-design.md; traced in reqs/).
import type { SourceFile } from 'typescript/ast';
import {
  stageOf,
  type FuncDecl,
  type ModuleDecl,
  type ModuleVarDecl,
} from '../../core/ir/nodes.js';
import { structsWithHandles } from '../../core/passes/caller-memory.js';
import { namesInModule } from '../../core/passes/fresh-names.js';
import { keepsHandle } from '../../core/passes/held-handles.js';
import { DEFAULT_PASSES, fixpoint, irEqual } from '../../core/passes/opt/optimize.js';
import { specializeAndInline } from '../../core/passes/specialize-and-inline.js';
import { reachFrom } from '../../core/passes/stage-bindings.js';
import type { TsCompilerDiagnostic } from './diagnostic.js';
import { renamedOf } from './host-functions/registry.js';
import { refuseHeldHandles } from './lower/chosen-handles.js';
import { adopt, type AuthoredModule } from './settle-handles/adopt.js';
import type { Names } from './settle-handles/value-types.js';
import { splitHolders } from './settle-handles/split.js';
import { unfilledCells, withoutUnmadeFunctions } from './settle-handles/unfilled-cells.js';

const MOST_ROUNDS = 8;

const reachedFrom = (m: ModuleDecl, roots: readonly FuncDecl[]): FuncDecl[] => {
  const { fns } = reachFrom(m, roots);
  return m.funcs.filter((f) => fns.has(f.name));
};

const reachedFromEntries = (m: ModuleDecl): ModuleDecl => ({
  ...m,
  funcs: reachedFrom(
    m,
    m.funcs.filter((f) => stageOf(f) !== undefined),
  ),
});

function reachedInARun(m: ModuleDecl, entries: readonly FuncDecl[]): ModuleDecl {
  let reached: ModuleDecl = { ...m, funcs: reachedFrom(m, entries) };
  for (let before = -1; before < unfilledCells(reached).size;) {
    before = unfilledCells(reached).size;
    reached = reachedFromEntries(withoutUnmadeFunctions(reached));
  }
  return reached;
}

function holdingFunctions(m: ModuleDecl): FuncDecl[] {
  const holders = structsWithHandles(m.structs);
  return m.funcs.filter((f) => keepsHandle(f, holders));
}

function functionsReaching(m: ModuleDecl, held: readonly FuncDecl[]): FuncDecl[] {
  const targets = new Set(held);
  return m.funcs.filter((f) => reachedFrom(m, [f]).some((g) => targets.has(g)));
}

function withoutHandleValues(split: ModuleDecl, names: Names): ModuleDecl {
  let plain = reachedFromEntries(split);
  for (let round = 0; round < MOST_ROUNDS && holdingFunctions(plain).length > 0; round++) {
    const always = new Set(holdingFunctions(plain).map((f) => f.name));
    const next = fixpoint(
      specializeAndInline(plain, { reserved: names.reserved, always }),
      DEFAULT_PASSES,
    );
    const again = reachedFromEntries(splitHolders(next, names));
    if (irEqual(again.funcs, plain.funcs)) return plain;
    plain = again;
  }
  return plain;
}

export function settleHandles(
  sourceFile: SourceFile,
  m: ModuleDecl,
  module: AuthoredModule,
  diagnostics: TsCompilerDiagnostic[],
): ModuleVarDecl[] {
  const vars = [...(m.vars ?? [])];
  if (diagnostics.some((d) => d.category === 'error')) return vars;
  const reaching = functionsReaching(m, holdingFunctions(m));
  const entries = reaching.filter((f) => stageOf(f) !== undefined);
  if (entries.length === 0) return vars;
  const reserved = new Set([...namesInModule(m), ...renamedOf(sourceFile).values()]);
  const names: Names = { reserved, valueStructs: new Map() };
  const split = splitHolders(reachedInARun(m, entries), names);
  const plain = withoutHandleValues(split, names);
  const kept = functionsReaching(plain, holdingFunctions(plain));
  const keeping = new Set(kept.map((f) => f.name));
  const refused = entries.filter((entry) => keeping.has(entry.name));
  for (const entry of refused) {
    const reached = reachedFrom(m, [entry]);
    refuseHeldHandles(sourceFile, m, { entries: [entry], reached, split }, diagnostics);
  }
  if (refused.length > 0) return vars;
  return adopt(module, plain, { of: m, replaced: new Set(reaching), reserved });
}
