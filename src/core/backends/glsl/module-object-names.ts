import type { ModuleDecl } from '../../ir/index.js';
import { sanitizeVariableNames } from '../../passes/variable-names.js';
import { plannedNames, type SpellingPlan } from '../../spelling-plan.js';

export function freeModuleObjectNames(m: ModuleDecl, plan: SpellingPlan): ModuleDecl {
  const objects = new Set(
    [...m.bindings, ...(m.vars ?? []), ...m.consts, ...(m.overrides ?? [])].map((o) => o.name),
  );
  return objects.size === 0
    ? m
    : sanitizeVariableNames(m, (name) => objects.has(name), plannedNames(plan.glsl));
}
