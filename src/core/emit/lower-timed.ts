import type { Backend } from '../backend.js';
import type { ModuleDecl } from '../ir/nodes.js';
import { assertBuiltins, assertCaps } from '../passes/required-caps.js';
import { settleConstExprs } from '../passes/const-expr.js';
import { lowerEmptyStructs } from '../passes/empty-struct.js';
import type { Fp64Flavor } from '../passes/fp64-lower.js';
import type { Fp64Passes } from './lower.js';
import { lowerModule } from '../passes/match-lower.js';
import { autoVars, optimizeAt, type OptLevel } from '../passes/opt/index.js';
import { restructureCalls } from '../passes/restructure-calls.js';
import { selectComposite } from '../passes/select-composite.js';
import { specializeAndInline } from '../passes/specialize-and-inline.js';
import { storageLoadReuse } from '../passes/storage-load-reuse.js';
import { validate } from '../passes/validate.js';
import { inheritSpellings, reservePlanned } from '../spelling-plan.js';
import { renameTargetOf } from '../passes/predeclared-names.js';

export type StageSink = (stage: string, ms: number) => void;

const nowMs = (): number => {
  const perf = (globalThis as { performance?: { now(): number } }).performance;
  return perf ? perf.now() : Date.now();
};

const stageTimer =
  (onStage: StageSink) =>
  <T>(name: string, run: () => T): T => {
    const t0 = nowMs();
    const out = run();
    onStage(name, nowMs() - t0);
    return out;
  };

export function lowerTimed(
  fp64: Fp64Passes,
  m: ModuleDecl,
  authored: ModuleDecl,
  be: Backend,
  level: OptLevel | undefined,
  fp64Flavor: Fp64Flavor | undefined,
  onStage: StageSink,
): ModuleDecl {
  const step = stageTimer(onStage);
  step('validate', () => validate(m));
  step('assertCaps', () => assertCaps(be, m));
  step('assertBuiltins', () => assertBuiltins(be, m));
  const av = step('autoVars', () => autoVars(m));
  const target = renameTargetOf(be.id);
  if (target !== undefined) reservePlanned(av, authored, target);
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
  if (target !== undefined) reservePlanned(lowered, authored, target);
  const optimized = step('optimize', () =>
    level === undefined || level === 'O2' ? be.optimize(lowered) : optimizeAt(lowered, level),
  );
  const settled = step('settleConstExprs', () => settleConstExprs(optimized));
  const guarded = step('hoistGuardFetch', () => fp64.hoistGuard(settled));
  return step('postLower', () => (be.postLower === undefined ? guarded : be.postLower(guarded)));
}
