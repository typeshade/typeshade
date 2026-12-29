import type { ModuleDecl } from '../ir/index.js';
import { UnsupportedFeatureError } from '../backend.js';
import { hostSpelling, isPlaceholder, type HostTarget } from '../host-spelling.js';
import { plannedNames, spellingsOf } from '../spelling-plan.js';
import { canonicalLanes } from './canonical-lanes.js';
import { isolateHostSymbols } from './host-symbols.js';
import { sequenceHostCalls } from './host-sequence.js';
import { sanitizeVariableNames } from './variable-names.js';
import { validate } from './validate.js';

export function sealHostSymbols(authored: ModuleDecl, target: HostTarget | undefined): ModuleDecl {
  const m = canonicalLanes(authored);
  if (m.externs?.every((x) => isPlaceholder(x.name)) !== false) return m;
  validate(m);
  return sequenceHostCalls(isolateHostSymbols(m, target));
}

export function validateForCpu(authored: ModuleDecl): ModuleDecl {
  const m = canonicalLanes(authored);
  validate(m);
  return m.externs?.every((x) => isPlaceholder(x.name)) !== false
    ? m
    : sequenceHostCalls(isolateHostSymbols(m));
}

export function freeHostNames(m: ModuleDecl, target: HostTarget | undefined): ModuleDecl {
  if (target === undefined || (m.externs ?? []).length === 0) return m;
  const taken = new Set(m.externs!.map((x) => hostSpelling(x, target)));
  const plan = spellingsOf(m)[target];
  const planned = [
    plan.funcs,
    plan.entries,
    plan.consts,
    plan.vars,
    plan.bindings,
    plan.overrides,
    plan.structs,
  ];
  const declared = [
    ...m.funcs,
    ...m.consts,
    ...(m.vars ?? []),
    ...m.bindings,
    ...(m.overrides ?? []),
    ...m.structs,
  ];
  for (const { name } of declared) {
    if (taken.has(name) && !planned.some((map) => map.has(name))) {
      throw new UnsupportedFeatureError(
        `${target}: the module uses "${name}" for a declaration that cannot be renamed and also declares a host symbol of that name, which is not supported yet`,
      );
    }
  }
  return sanitizeVariableNames(m, (name) => taken.has(name), plannedNames(plan));
}
