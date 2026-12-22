import ts from 'typescript';
import type { Unit } from './types.js';

export function declaredParts(units: readonly Unit[]): ReadonlyMap<Unit, readonly Unit[]> {
  const groups = new Map<string, Unit[]>();
  for (const u of units) {
    if (!ts.isFunctionDeclaration(u.stmt) && !ts.isModuleDeclaration(u.stmt)) continue;
    if (u.names.length !== 1) continue;
    const key = [u.file.name, u.stmt.kind, u.names[0]!.text].join('\0');
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  const parts = new Map<Unit, readonly Unit[]>();
  for (const group of groups.values()) {
    for (const u of group) {
      parts.set(u, group);
      for (const other of group) if (other !== u) u.refs.add(other);
    }
  }
  return parts;
}
