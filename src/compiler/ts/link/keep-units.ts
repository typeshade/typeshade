import type { Identifier, Statement } from 'typescript/ast';
import type { ExportRef } from './entry-exports.js';
import type { ProgramFile, Unit } from './types.js';

export interface KeptUnits {
  readonly kept: ReadonlySet<Unit>;
  readonly keptFiles: ReadonlySet<ProgramFile>;
  readonly globals: ReadonlyMap<ProgramFile, ReadonlyMap<string, Identifier[]>>;
}

export function keepReachable(
  units: readonly Unit[],
  unitOfStatement: ReadonlyMap<Statement, Unit>,
  whole: ReadonlySet<ProgramFile>,
  entryExports: readonly ExportRef[],
  globalsOf: ReadonlyMap<Statement, ReadonlyMap<string, Identifier[]>>,
): KeptUnits {
  const kept = new Set<Unit>();
  const work: Unit[] = [];
  const keep = (u: Unit): void => {
    if (kept.has(u)) return;
    kept.add(u);
    work.push(u);
  };
  for (const u of units) if (whole.has(u.file)) keep(u);
  for (const e of entryExports) keep(e.unit);
  while (work.length > 0) for (const r of work.pop()!.refs) keep(r);
  const keptFiles = new Set<ProgramFile>();
  for (const u of kept) keptFiles.add(u.file);
  for (const f of whole) keptFiles.add(f);
  const globals = new Map<ProgramFile, Map<string, Identifier[]>>();
  for (const f of keptFiles) {
    const g = new Map<string, Identifier[]>();
    for (const stmt of f.sf.statements) {
      const unit = unitOfStatement.get(stmt);
      if (unit !== undefined && !kept.has(unit)) continue;
      for (const [name, ids] of globalsOf.get(stmt) ?? [])
        g.set(name, [...(g.get(name) ?? []), ...ids]);
    }
    globals.set(f, g);
  }
  return { kept, keptFiles, globals };
}
