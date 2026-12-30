import {
  declaredBuiltins,
  declaredInputs,
  deriveComputeIds,
  inputKey,
} from '../../core/debug/stage-inputs.js';
import type { CpuValue } from '../../core/cpu-runtime.js';
import type { FuncDecl, ShaderType } from '../../core/ir/index.js';
import { setOwnField } from '../../core/own-field.js';
import type { Shapes } from '../../core/results/shape.js';
import { isObject, overlay, type Report } from './author-values.js';

export interface GivenInvocation {
  readonly builtins: ReadonlyMap<string, unknown>;
  readonly inputs: ReadonlyMap<string, unknown>;
  readonly dispatch?: readonly number[] | undefined;
}

export function invocationOf(
  decl: FuncDecl,
  shapes: Shapes,
  value: unknown,
  path: string,
  report: Report,
): GivenInvocation {
  const { problems, removed } = report;
  const builtins = new Map<string, unknown>();
  const inputs = new Map<string, unknown>();
  if (!isObject(value)) {
    problems.push(`${path}: expected one invocation as an object`);
    return { builtins, inputs };
  }
  const earlier = problems.length;
  const gone = removed.length;
  const { inputs: named = {}, dispatch, ...rest } = value;
  const declared = declaredBuiltins(decl, shapes.structs);
  const spellings = declaredInputs(decl, shapes.structs);
  for (const [id, given] of Object.entries(rest)) {
    const type = declared.get(id);
    if (type === undefined) removed.push(`${path}: "${id}" is not a builtin ${decl.name} declares`);
    else {
      const found: Report = { problems: [], removed: [] };
      overlay(undefined, given, type, shapes, `${path}: builtin "${id}"`, found);
      if (found.problems.length === 0) builtins.set(id, given);
      else problems.push(...found.problems);
    }
  }
  if (!isObject(named)) problems.push(`${path}: "inputs" takes an object keyed by name`);
  for (const [name, given] of Object.entries(isObject(named) ? named : {})) {
    const slot = spellings.get(name);
    if (slot === undefined) removed.push(`${path}: "${name}" is not an input ${decl.name} takes`);
    else if (slot.ambiguous)
      problems.push(
        `${path}: "${name}" is an input of more than one parameter; write "parameter.${name}"`,
      );
    else inputs.set(slot.key, given);
  }
  const triple =
    dispatch === undefined ||
    (Array.isArray(dispatch) &&
      dispatch.length === 3 &&
      dispatch.every((n) => Number.isInteger(n) && n > 0));
  if (!triple) problems.push(`${path}: "dispatch" takes three positive integers, [x, y, z]`);
  else if (problems.length === earlier && removed.length === gone)
    deriveComputeIds(
      decl,
      declared,
      new Map(builtins) as Map<string, CpuValue>,
      dispatch as number[] | undefined,
      problems,
    );
  return {
    builtins,
    inputs,
    dispatch: triple ? (dispatch as number[] | undefined) : undefined,
  };
}

export function applyInvocation(
  decl: FuncDecl,
  shapes: Shapes,
  args: readonly CpuValue[],
  given: GivenInvocation,
  path: string,
  report: Report,
): CpuValue[] {
  const at = (id: string | undefined, key: string, trial: CpuValue, type: ShaderType): CpuValue => {
    const has = id === undefined ? given.inputs.has(key) : given.builtins.has(id);
    if (!has) return trial;
    const value = id === undefined ? given.inputs.get(key) : given.builtins.get(id);
    return overlay(trial, value, type, shapes, path, report);
  };
  return decl.params.map((p, i) => {
    const trial = args[i]!;
    if (p.builtin !== undefined) return at(p.builtin, '', trial, p.type);
    if (p.type.kind !== 'struct') return at(undefined, inputKey(p.name), trial, p.type);
    const out: Record<string, CpuValue> = {
      ...(trial as Record<string, CpuValue>),
    };
    for (const f of shapes.structs.get(p.type.name)?.fields ?? [])
      setOwnField(
        out,
        f.name,
        at(f.builtin, inputKey(`${p.name}.${f.name}`), out[f.name]!, f.type),
      );
    return out as CpuValue;
  });
}
