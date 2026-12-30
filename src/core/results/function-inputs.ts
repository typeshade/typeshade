import type { CpuValue } from '../cpu-runtime.js';
import type { FuncDecl, ModuleDecl, ShaderType, StructDecl } from '../ir/index.js';
import { stageOf } from '../ir/index.js';
import { setOwnField } from '../own-field.js';
import { builtinValue, computeIds, type GivenIds, type Invocation } from './builtin-inputs.js';
import { trialValues, type TrialScope } from './trial.js';

export function scopeOf(m: ModuleDecl, choiceOf: TrialScope['choiceOf']): TrialScope {
  return {
    choiceOf,
    structs: new Map(m.structs.map((s) => [s.name, s])),
    overrides: new Map((m.overrides ?? []).map((o) => [o.name, o.default])),
  };
}

export function hasComputeIds(decl: FuncDecl): boolean {
  return stageOf(decl) === 'compute';
}

export function argumentsOf(
  decl: FuncDecl,
  scope: TrialScope,
  run: number,
  given: GivenIds = {},
): CpuValue[] {
  const trial = trialValues(scope, run);
  const invocation: Invocation = {
    run,
    ids: hasComputeIds(decl) ? computeIds(decl, scope.overrides, run, given) : {},
  };
  const structs: ReadonlyMap<string, StructDecl> = scope.structs;
  const builtin = (id: string, type: ShaderType): CpuValue =>
    builtinValue(id, type, invocation, structs, trial);
  return decl.params.map((p) => {
    if (p.builtin !== undefined) return builtin(p.builtin, p.type);
    const struct = p.type.kind === 'struct' ? structs.get(p.type.name) : undefined;
    if (struct === undefined || !struct.fields.some((f) => f.builtin !== undefined))
      return trial(p.type, `param:${p.name}`);
    const out: Record<string, CpuValue> = {};
    for (const f of struct.fields)
      setOwnField(
        out,
        f.name,
        f.builtin === undefined
          ? trial(f.type, `param:${p.name}.${f.name}`)
          : builtin(f.builtin, f.type),
      );
    return out as CpuValue;
  });
}
