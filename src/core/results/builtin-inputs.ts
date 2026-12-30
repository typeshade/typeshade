import type { CpuValue } from '../cpu-runtime.js';
import type { FuncDecl, ShaderType, StructDecl } from '../ir/index.js';
import { workgroupShapeOf } from '../ir/index.js';
import { resolveWorkgroupShape } from '../ir/workgroup.js';
import { hashOf, randomFrom, type Random } from './random.js';

export type ComputeIds = Readonly<Record<string, CpuValue>>;

export interface Invocation {
  readonly run: number;
  readonly ids: ComputeIds;
}

export interface GivenIds {
  readonly global_invocation_id?: CpuValue | undefined;
  readonly local_invocation_id?: CpuValue | undefined;
  readonly workgroup_id?: CpuValue | undefined;
  readonly num_workgroups?: CpuValue | undefined;
}

const randomFor = (id: string, run: number): Random => randomFrom(hashOf(`${String(run)}|${id}`));

export function computeIds(
  decl: FuncDecl,
  overrides: ReadonlyMap<string, number | boolean>,
  run: number,
  given: GivenIds = {},
): ComputeIds {
  const size = resolveWorkgroupShape(
    workgroupShapeOf(decl) ?? [64, 1, 1],
    decl.workgroupSizeOverrides,
    overrides as ReadonlyMap<string, CpuValue>,
  );
  const random = randomFor('builtin:global_invocation_id', run);
  const below = (n: number): number => Math.floor(random() * n);
  const gid = given.global_invocation_id as number[] | undefined;
  const local =
    (given.local_invocation_id as number[] | undefined) ??
    size.map((n, i) => (gid === undefined ? below(n) : gid[i]! % n));
  const group =
    (given.workgroup_id as number[] | undefined) ??
    size.map((n, i) => (gid === undefined ? below(1 + (run % 5)) : Math.floor(gid[i]! / n)));
  return {
    global_invocation_id: gid ?? size.map((n, i) => group[i]! * n + local[i]!),
    local_invocation_id: local,
    local_invocation_index: local[0]! + local[1]! * size[0]! + local[2]! * size[0]! * size[1]!,
    workgroup_id: group,
    num_workgroups: given.num_workgroups ?? group.map((g) => g + 1 + below(3)),
  };
}

function components(type: ShaderType, value: (i: number) => number): CpuValue {
  return type.kind === 'vec' ? Array.from({ length: type.n }, (_, i) => value(i)) : value(0);
}

export function builtinValue(
  id: string,
  type: ShaderType,
  invocation: Invocation,
  structs: ReadonlyMap<string, StructDecl>,
  other: (type: ShaderType, path: string) => CpuValue,
): CpuValue {
  const computed = invocation.ids[id];
  if (computed !== undefined) return computed;
  const random = randomFor(`builtin:${id}`, invocation.run);
  const below = (n: number): number => Math.floor(random() * n);
  switch (id) {
    case 'position':
      return [below(1920) + 0.5, below(1080) + 0.5, Math.fround(random()), 1];
    case 'front_facing':
      return random() < 0.5;
    case 'vertex_index':
      return components(type, () => below(64));
    case 'instance_index':
      return components(type, () => below(8));
    case 'sample_index':
      return components(type, () => below(4));
    case 'sample_mask':
      return components(type, () => below(16));
    case 'subgroup_size':
      return components(type, () => 32);
    case 'subgroup_invocation_id':
      return components(type, () => below(32));
    case 'primitive_index':
      return components(type, () => below(1000));
    default:
      return type.kind === 'struct' && structs.get(type.name) === undefined
        ? 0
        : other(type, `builtin:${id}`);
  }
}
