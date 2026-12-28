import type { Stmt } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { isSharedByCopies } from '../../context/clone-ir.js';

const NAMING: ReadonlySet<PropertyKey> = new Set([
  'name',
  '__movedInto',
  '__movedUnit',
  '__lanesOf',
  '__runsFirst',
]);

function copied(value: unknown, renamed: ReadonlyMap<string, string>, naming: boolean): unknown {
  if (typeof value === 'string') return naming ? (renamed.get(value) ?? value) : value;
  if (Array.isArray(value)) return value.map((v) => copied(v, renamed, naming));
  if (value === null || typeof value !== 'object') return value;
  const [from, out] = [value as Record<PropertyKey, unknown>, {} as Record<PropertyKey, unknown>];
  for (const key of Reflect.ownKeys(from))
    out[key] = isSharedByCopies(key) ? from[key] : copied(from[key], renamed, NAMING.has(key));
  return out;
}

function declaredIn(value: unknown, found: Set<string>): Set<string> {
  if (Array.isArray(value)) for (const v of value) declaredIn(v, found);
  else if (value !== null && typeof value === 'object') {
    const node = value as Record<string, unknown>;
    if (node['s'] === 'let' || node['s'] === 'var') found.add(node['name'] as string);
    for (const [key, v] of Object.entries(node)) if (!isSharedByCopies(key)) declaredIn(v, found);
  }
  return found;
}

export function copyOfStep(step: readonly Stmt[], scope: LoweringScope): Stmt[] {
  const renamed = new Map(
    [...declaredIn(step, new Set())].flatMap((name): (readonly [string, string])[] => {
      const binding = scope.resolveIr(name);
      if (binding === undefined) return [];
      const base = name.replace(/_\d+$/, '');
      return [[name, scope.defineTemp(base, binding.type, binding.mutable)]];
    }),
  );
  return copied(step, renamed, false) as Stmt[];
}
