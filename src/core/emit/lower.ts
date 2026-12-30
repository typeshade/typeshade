import { withoutHostFunctions } from '../passes/without-host-functions.js';
import type { Backend } from '../backend.js';
import type { ModuleDecl } from '../ir/index.js';
import { validate } from '../passes/validate.js';
import { assertCaps, assertBuiltins } from '../passes/required-caps.js';
import { lowerModule } from '../passes/match-lower.js';
import { selectComposite } from '../passes/select-composite.js';
import { lowerEmptyStructs } from '../passes/empty-struct.js';
import { settleConstExprs } from '../passes/const-expr.js';
import type { Fp64Flavor, Fp64LowerOptions } from '../passes/fp64-lower.js';
import { autoVars, optimizeAt, type OptLevel } from '../passes/opt/index.js';
import type { EntryOwner } from '../passes/const-lift.js';
import { lowerTimed, type StageSink } from './lower-timed.js';
import { specializeAndInline } from '../passes/specialize-and-inline.js';
import { restructureCalls } from '../passes/restructure-calls.js';
import { storageLoadReuse } from '../passes/storage-load-reuse.js';
import { freeHostNames, sealHostSymbols } from '../passes/host-lowering.js';
import { renameFunctions, renameTargetOf } from '../passes/rename-predeclared.js';
import {
  assertHostOwnedSpellable,
  inheritSpellings,
  reservePlanned,
  spellingsOf,
} from '../spelling-plan.js';

export interface Fp64Passes {
  readonly lower: (m: ModuleDecl, opts?: Fp64LowerOptions) => ModuleDecl;
  readonly hoistGuard: (m: ModuleDecl) => ModuleDecl;
}

export function lowerWith(
  fp64: Fp64Passes,
  m: ModuleDecl,
  be: Backend,
  entries: EntryOwner,
  level?: OptLevel,
  fp64Flavor?: Fp64Flavor,
  onStage?: StageSink,
): ModuleDecl {
  const authored = inheritSpellings(withoutHostFunctions(m), m);
  const target = renameTargetOf(be.id);
  if (target !== undefined) assertHostOwnedSpellable(authored, target);
  const sealed = sealHostSymbols(authored, target);
  const lowered = inheritSpellings(
    lowerFrom(fp64, sealed, be, entries, level, fp64Flavor, onStage),
    authored,
  );
  return freeHostNames(lowered, target);
}

function lowerFrom(
  fp64: Fp64Passes,
  authored: ModuleDecl,
  be: Backend,
  entries: EntryOwner,
  level: OptLevel | undefined,
  fp64Flavor: Fp64Flavor | undefined,
  onStage: StageSink | undefined,
): ModuleDecl {
  let m = authored;
  const renameFor = renameTargetOf(be.id);
  if (renameFor !== undefined) m = renameFunctions(m, spellingsOf(authored)[renameFor].funcs);
  if (onStage !== undefined) return lowerTimed(fp64, m, authored, be, level, fp64Flavor, onStage);
  validate(m);
  assertCaps(be, m);
  assertBuiltins(be, m);
  const varred = autoVars(m);
  if (renameFor !== undefined) reservePlanned(varred, authored, renameFor);
  const pre = inheritSpellings(
    lowerEmptyStructs(
      selectComposite(
        fp64.lower(
          level === undefined || level === 'O2'
            ? storageLoadReuse(restructureCalls(specializeAndInline(lowerModule(varred))))
            : lowerModule(varred),
          fp64Flavor ? { flavor: fp64Flavor } : undefined,
        ),
      ),
    ),
    authored,
  );
  const lowered = be.preOptimize === undefined ? pre : be.preOptimize(pre);
  if (renameFor !== undefined) reservePlanned(lowered, authored, renameFor);
  const optimized = fp64.hoistGuard(
    settleConstExprs(
      level === undefined || level === 'O2' ? be.optimize(lowered) : optimizeAt(lowered, level),
      entries,
    ),
  );
  return be.postLower === undefined ? optimized : be.postLower(optimized);
}
