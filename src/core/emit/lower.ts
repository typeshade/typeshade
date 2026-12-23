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
import { specializeAndInline } from '../passes/specialize-and-inline.js';
import { restructureCalls } from '../passes/restructure-calls.js';
import { storageLoadReuse } from '../passes/storage-load-reuse.js';
import { freeHostNames, sealHostSymbols } from '../passes/host-lowering.js';
import { renameFunctions, renameTargetOf } from '../passes/rename-predeclared.js';
import { assertHostOwnedSpellable, inheritSpellings, spellingsOf } from '../spelling-plan.js';

export interface Fp64Passes {
  readonly lower: (m: ModuleDecl, opts?: Fp64LowerOptions) => ModuleDecl;
  readonly hoistGuard: (m: ModuleDecl) => ModuleDecl;
}

export type StageSink = (stage: string, ms: number) => void;

export function lowerWith(
  fp64: Fp64Passes,
  m: ModuleDecl,
  be: Backend,
  level?: OptLevel,
  fp64Flavor?: Fp64Flavor,
  onStage?: StageSink,
): ModuleDecl {
  const authored = inheritSpellings(withoutHostFunctions(m), m);
  const target = renameTargetOf(be.id);
  if (target !== undefined) assertHostOwnedSpellable(authored, target);
  const sealed = sealHostSymbols(authored, target);
  const lowered = inheritSpellings(
    lowerFrom(fp64, sealed, be, level, fp64Flavor, onStage),
    authored,
  );
  return freeHostNames(lowered, target);
}

function lowerFrom(
  fp64: Fp64Passes,
  authored: ModuleDecl,
  be: Backend,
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
  const pre = inheritSpellings(
    lowerEmptyStructs(
      selectComposite(
        fp64.lower(
          level === undefined || level === 'O2'
            ? storageLoadReuse(restructureCalls(specializeAndInline(lowerModule(autoVars(m)))))
            : lowerModule(autoVars(m)),
          fp64Flavor ? { flavor: fp64Flavor } : undefined,
        ),
      ),
    ),
    authored,
  );
  const lowered = be.preOptimize === undefined ? pre : be.preOptimize(pre);
  const optimized = fp64.hoistGuard(
    settleConstExprs(level === undefined ? be.optimize(lowered) : optimizeAt(lowered, level)),
  );
  return be.postLower === undefined ? optimized : be.postLower(optimized);
}

const nowMs = (): number => {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
};

function lowerTimed(
  fp64: Fp64Passes,
  m: ModuleDecl,
  authored: ModuleDecl,
  be: Backend,
  level: OptLevel | undefined,
  fp64Flavor: Fp64Flavor | undefined,
  onStage: StageSink,
): ModuleDecl {
  const step = <T>(name: string, run: () => T): T => {
    const t0 = nowMs();
    const out = run();
    onStage(name, nowMs() - t0);
    return out;
  };
  step('validate', () => validate(m));
  step('assertCaps', () => assertCaps(be, m));
  step('assertBuiltins', () => assertBuiltins(be, m));
  const av = step('autoVars', () => autoVars(m));
  const lm = step('lowerModule', () => lowerModule(av));
  const specialized = step('specializeCalls', () =>
    level === undefined || level === 'O2' ? specializeAndInline(lm) : lm,
  );
  const restructured = step('restructureCalls', () =>
    level === undefined || level === 'O2' ? restructureCalls(specialized) : specialized,
  );
  const cached = step('storageLoadReuse', () =>
    level === undefined || level === 'O2' ? storageLoadReuse(restructured) : restructured,
  );
  const f64 = step('fp64Lower', () =>
    fp64.lower(cached, fp64Flavor ? { flavor: fp64Flavor } : undefined),
  );
  const composite = step('selectComposite', () => selectComposite(f64));
  const empty = step('lowerEmptyStructs', () => lowerEmptyStructs(composite));
  const pre = inheritSpellings(empty, authored);
  const lowered = step('preOptimize', () =>
    be.preOptimize === undefined ? pre : be.preOptimize(pre),
  );
  const optimized = step('optimize', () =>
    level === undefined ? be.optimize(lowered) : optimizeAt(lowered, level),
  );
  const settled = step('settleConstExprs', () => settleConstExprs(optimized));
  const guarded = step('hoistGuardFetch', () => fp64.hoistGuard(settled));
  return step('postLower', () => (be.postLower === undefined ? guarded : be.postLower(guarded)));
}
