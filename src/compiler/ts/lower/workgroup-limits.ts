import type { WorkgroupShape } from '../../../core/ir/nodes.js';

const DEFAULT_WORKGROUP_LIMITS = {
  maxComputeWorkgroupSizeX: 256,
  maxComputeWorkgroupSizeY: 256,
  maxComputeWorkgroupSizeZ: 64,
  maxComputeInvocationsPerWorkgroup: 256,
} as const;

export const MAX_WRITTEN_WORKGROUP_SIZE = 2147483647;
export const MAX_WORKGROUP_GRID = 4294967295;

export function overDefaultWorkgroupLimit(shape: WorkgroupShape): string | undefined {
  const [x, y, z] = shape;
  const L = DEFAULT_WORKGROUP_LIMITS;
  if (x > L.maxComputeWorkgroupSizeX)
    return `has x = ${x}, over maxComputeWorkgroupSizeX (${L.maxComputeWorkgroupSizeX})`;
  if (y > L.maxComputeWorkgroupSizeY)
    return `has y = ${y}, over maxComputeWorkgroupSizeY (${L.maxComputeWorkgroupSizeY})`;
  if (z > L.maxComputeWorkgroupSizeZ)
    return `has z = ${z}, over maxComputeWorkgroupSizeZ (${L.maxComputeWorkgroupSizeZ})`;
  const n = x * y * z;
  if (n > L.maxComputeInvocationsPerWorkgroup)
    return `has ${n} invocations, over maxComputeInvocationsPerWorkgroup (${L.maxComputeInvocationsPerWorkgroup})`;
  return undefined;
}

export function workgroupRangeNote(
  sizes: readonly number[],
  expressions: readonly (string | undefined)[],
  overrideNames: readonly (string | undefined)[],
): string | undefined {
  if (sizes.length === 0 || sizes.length > 3) return undefined;
  if (sizes.some((n, axis) => expressions[axis] === undefined && n > MAX_WRITTEN_WORKGROUP_SIZE))
    return `: a size written as a number is at most ${MAX_WRITTEN_WORKGROUP_SIZE}`;
  if (
    overrideNames.every((name) => name === undefined) &&
    sizes.reduce((product, n) => product * n, 1) > MAX_WORKGROUP_GRID
  )
    return `: the sizes multiply to at most ${MAX_WORKGROUP_GRID}`;
  return undefined;
}
