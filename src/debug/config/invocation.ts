import type { CpuValue } from '../../core/cpu-runtime.js';
import type { FuncDecl, StructDecl } from '../../core/ir/nodes.js';
import { stageOf, workgroupShapeOf } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { typeKey } from '../../core/ir/types.js';
import { setOwnField } from '../../core/own-field.js';
import { coerceValue, shapeError, zeroValueOf } from '../../core/debug/value.js';
import type { DebugInvocation } from './types.js';

const DERIVED = ['workgroup_id', 'local_invocation_id', 'local_invocation_index'] as const;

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

function deriveComputeIds(
  decl: FuncDecl,
  declared: ReadonlyMap<string, ShaderType>,
  resolved: Map<string, CpuValue>,
  dispatch: readonly number[] | undefined,
  problems: string[],
): void {
  if (stageOf(decl) !== 'compute') return;

  if (declared.has('num_workgroups')) {
    const fromDispatch = [...(dispatch ?? [1, 1, 1])];
    const given = resolved.get('num_workgroups');
    if (given === undefined) resolved.set('num_workgroups', fromDispatch as CpuValue);
    else if (dispatch !== undefined && !sameValue(given, fromDispatch as CpuValue)) {
      problems.push(
        `"num_workgroups" is ${JSON.stringify(given)}, but dispatch is ` +
          `${JSON.stringify(fromDispatch)}; supply one or the other, not a pair that disagrees`,
      );
    }
  }

  const gid = resolved.get('global_invocation_id');
  if (gid === undefined) return;
  if (!Array.isArray(gid)) {
    problems.push(
      `"global_invocation_id" is declared ` +
        `${typeKey(declared.get('global_invocation_id')!)} on ${decl.name}, so the compute ids ` +
        `cannot be derived from it; declare it as a vec3u or supply each id explicitly`,
    );
    return;
  }
  const ids = gid as number[];

  const size = workgroupShapeOf(decl) ?? [64, 1, 1];
  if (size.some((n) => n <= 0)) {
    problems.push(
      `${decl.name} is @compute([${size.join(', ')}]), which has no invocations to derive an id from`,
    );
    return;
  }
  const local = ids.map((v, i) => ((v % size[i]!) + size[i]!) % size[i]!);
  const group = ids.map((v, i) => Math.floor(v / size[i]!));
  const index = local[0]! + local[1]! * size[0]! + local[2]! * size[0]! * size[1]!;
  const derivation: Record<(typeof DERIVED)[number], CpuValue> = {
    workgroup_id: group,
    local_invocation_id: local,
    local_invocation_index: index,
  };
  for (const id of DERIVED) {
    if (!declared.has(id)) continue;
    const given = resolved.get(id);
    if (given === undefined) {
      resolved.set(id, derivation[id]);
      continue;
    }
    if (!sameValue(given, derivation[id])) {
      problems.push(
        `"${id}" is ${JSON.stringify(given)}, but global_invocation_id ` +
          `${JSON.stringify(ids)} with @compute([${size.join(', ')}]) derives ` +
          `${JSON.stringify(derivation[id])}; supply one or the other, not a pair that disagrees`,
      );
    }
  }
}

const sameValue = (a: CpuValue, b: CpuValue): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
    : Object.is(a, b);

const inputKey = (name: string): string => `@in:${name}`;

function declaredBuiltins(
  decl: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
): ReadonlyMap<string, ShaderType> {
  const out = new Map<string, ShaderType>();
  for (const p of decl.params) {
    if (p.builtin) {
      out.set(p.builtin, p.type);
      continue;
    }
    if (p.type.kind === 'struct') {
      for (const f of structs.get(p.type.name)?.fields ?? []) {
        if (f.builtin) out.set(f.builtin, f.type);
      }
    }
  }
  return out;
}

function declaredInputs(
  decl: FuncDecl,
  structs: ReadonlyMap<string, StructDecl>,
): ReadonlyMap<string, InputSlot> {
  const out = new Map<string, InputSlot>();
  const fields: { owner: string; field: string; type: ShaderType }[] = [];
  for (const p of decl.params) {
    if (p.builtin) continue;
    if (p.type.kind === 'struct') {
      for (const f of structs.get(p.type.name)?.fields ?? []) {
        if (!f.builtin) fields.push({ owner: p.name, field: f.name, type: f.type });
      }
      continue;
    }
    out.set(p.name, { key: inputKey(p.name), type: p.type });
  }
  const owners = new Map<string, string[]>();
  for (const f of fields) owners.set(f.field, [...(owners.get(f.field) ?? []), f.owner]);

  for (const f of fields) {
    const key = inputKey(`${f.owner}.${f.field}`);
    out.set(`${f.owner}.${f.field}`, { key, type: f.type });
    if (decl.params.some((p) => !p.builtin && p.type.kind !== 'struct' && p.name === f.field))
      continue;
    const sharing = owners.get(f.field)!;
    if (sharing.length === 1) out.set(f.field, { key, type: f.type });
    else out.set(f.field, { key, type: f.type, ambiguous: sharing });
  }
  return out;
}

interface InputSlot {
  readonly key: string;
  readonly type: ShaderType;
  readonly ambiguous?: readonly string[];
}
