import type { CpuValue } from '../../core/cpu-runtime.js';
import type { FuncDecl, StructDecl } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import {
  declaredBuiltins,
  declaredInputs,
  deriveComputeIds,
  inputKey,
} from '../../core/debug/stage-inputs.js';
import { setOwnField } from '../../core/own-field.js';
import { coerceValue, shapeError, zeroValueOf } from '../../core/debug/value.js';
import type { DebugInvocation } from './types.js';

/** The entry's parameters, positionally, from an invocation keyed by builtin id and name.
 *
 *  Exported from `typeshade/debug`.
 *
 *  @param decl - the entry point.
 *  @param invocation - the inputs, as {@link DebugInvocation} describes them.
 *  @param structs - the module's struct declarations, for a struct-typed parameter.
 *  @param problems - collected here rather than thrown, so a caller can report every fault at
 *    once; pass a fresh array and check it.
 *  @returns one {@link CpuValue} per declared parameter, in declaration order.
 */
export function resolveInvocation(
  decl: FuncDecl,
  invocation: DebugInvocation,
  structs: ReadonlyMap<string, StructDecl>,
  problems: string[],
): CpuValue[] {
  const declared = declaredBuiltins(decl, structs);
  const supplied = { ...invocation };
  delete (supplied as Record<string, unknown>)['inputs'];
  const dispatch = invocation.dispatch;
  delete (supplied as Record<string, unknown>)['dispatch'];
  if (dispatch !== undefined) {
    const bad =
      !Array.isArray(dispatch) || dispatch.length !== 3 || dispatch.some((n) => !Number.isFinite(n))
        ? 'must be three finite numbers, [x, y, z]'
        : dispatch.some((n) => n <= 0)
          ? 'must be positive; a dispatch of zero workgroups runs nothing'
          : undefined;
    if (bad) problems.push(`"dispatch" ${bad}`);
  }

  for (const key of Object.keys(supplied)) {
    if (!declared.has(key)) {
      const list = [...declared.keys()].sort().join(', ');
      problems.push(
        `"${key}" is not a builtin this entry declares; ${decl.name} declares ${list || 'none'}` +
          ` (a @location input goes under "inputs")`,
      );
    }
  }

  const resolved = new Map<string, CpuValue>();
  for (const [id, type] of declared) {
    const given = supplied[id] as CpuValue | undefined;
    if (given === undefined) continue;
    const bad = shapeError(given, type, structs);
    if (bad) problems.push(`builtin "${id}": ${bad}`);
    else resolved.set(id, coerceValue(given, type, structs));
  }
  deriveComputeIds(decl, declared, resolved, dispatch, problems);

  const inputs = invocation.inputs ?? {};
  const spellings = declaredInputs(decl, structs);
  for (const name of Object.keys(inputs)) {
    if (!Object.hasOwn(inputs, name)) continue;
    const slot = spellings.get(name);
    if (!slot) {
      const list = [...spellings.keys()].sort().join(', ');
      problems.push(
        `"${name}" is not an input this entry declares; ${decl.name} takes ${list || 'none'}`,
      );
      continue;
    }
    if (slot.ambiguous) {
      problems.push(
        `"${name}" is declared by more than one parameter of ${decl.name} ` +
          `(${slot.ambiguous.join(', ')}); name it as one of ` +
          `${slot.ambiguous.map((o) => `"${o}.${name}"`).join(' or ')}`,
      );
      continue;
    }
    const given = inputs[name];
    if (given === undefined) continue;
    const bad = shapeError(given, slot.type, structs);
    if (bad) problems.push(`input "${name}": ${bad}`);
    else resolved.set(slot.key, coerceValue(given, slot.type, structs));
  }

  return decl.params.map((p) => {
    if (p.builtin) return resolved.get(p.builtin) ?? builtinDefault(p.builtin, p.type, structs);
    if (p.type.kind === 'struct') {
      const sd = structs.get(p.type.name);
      if (!sd) return zeroValueOf(p.type, structs);
      const out: Record<string, CpuValue> = {};
      for (const f of sd.fields) {
        const hit = f.builtin
          ? resolved.get(f.builtin)
          : resolved.get(inputKey(`${p.name}.${f.name}`));
        setOwnField(
          out,
          f.name,
          hit ??
            (f.builtin ? builtinDefault(f.builtin, f.type, structs) : zeroValueOf(f.type, structs)),
        );
      }
      return out;
    }
    return resolved.get(inputKey(p.name)) ?? zeroValueOf(p.type, structs);
  });
}

function builtinDefault(
  id: string,
  type: ShaderType,
  structs: ReadonlyMap<string, StructDecl>,
): CpuValue {
  if (id === 'position' && type.kind === 'vec' && type.n === 4) return [0, 0, 0, 1];
  if (id === 'front_facing' && type.kind === 'scalar' && type.scalar === 'bool') return true;
  return zeroValueOf(type, structs);
}
