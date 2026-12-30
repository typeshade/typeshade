import type { CpuValue } from '../cpu-runtime.js';
import type { FuncDecl, StructDecl } from '../ir/nodes.js';
import { stageOf, workgroupShapeOf } from '../ir/nodes.js';
import type { ShaderType } from '../ir/types.js';
import { typeKey } from '../ir/types.js';

const DERIVED = ['workgroup_id', 'local_invocation_id', 'local_invocation_index'] as const;

export function deriveComputeIds(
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

export const inputKey = (name: string): string => `@in:${name}`;

export function declaredBuiltins(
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

export function declaredInputs(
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

export interface InputSlot {
  readonly key: string;
  readonly type: ShaderType;
  readonly ambiguous?: readonly string[];
}
