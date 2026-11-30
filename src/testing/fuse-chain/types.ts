import type { KernelFace } from '../../core/host-kernel.js';
import type { ModuleDecl } from '../../core/ir/index.js';
import type { KernelPlan } from '../../core/passes/kernel-prune.js';
import type { PlanFold, PlanSchedule } from '../../core/testing/kernel-plan.js';

export interface Lowered {
  readonly face: KernelFace;
  readonly m: ModuleDecl;
  readonly fn: string;
  readonly plan: KernelPlan;
}

export interface PlannedGroup {
  readonly calls: readonly number[];
  readonly contracted?: readonly object[];
}

export type GroupFault =
  'skip-first-iteration' | 'drop-last-level' | 'zero-partials' | 'local-starts-at-one';

export type GroupStep =
  | {
      readonly entry: string;
      readonly wg: readonly [number, number, number];
      readonly values: Record<string, unknown>;
    }
  | { readonly clear: readonly string[] };

export interface FusedRun {
  readonly steps: readonly GroupStep[];
  readonly partials: PlanSchedule['partials'];
  readonly folds: readonly PlanFold[];
}
