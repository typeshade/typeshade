import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import type { ExportRef } from './entry-exports.js';
import type { NameBook } from './emitted-names.js';
import { hasModifier } from './statements.js';
import type { ProgramFile, Unit } from './types.js';

export interface ExportPlan {
  readonly keepsExport: ReadonlySet<Unit>;
  readonly dropsExport: ReadonlySet<Unit>;
  readonly exportList: readonly { readonly text: string; readonly at: Node }[];
}

export function planExports(
  entry: ProgramFile,
  entryExports: readonly ExportRef[],
  declarationsBeside: ReadonlyMap<Unit, readonly Unit[]>,
  book: NameBook,
): ExportPlan {
  const keepsExport = new Set<Unit>();
  const exportList: { text: string; at: Node }[] = [];
  for (const e of entryExports) {
    const name = book.emittedName(e.unit, e.declared);
    const declares = e.unit.names.some((n) => n.text === e.declared);
    if (e.unit.file === entry) {
      if (name !== e.name || !hasModifier(e.unit.stmt, SyntaxKind.ExportKeyword)) {
        exportList.push({ text: `export { ${name} as ${e.name} };`, at: e.at });
      }
      continue;
    }
    if (
      name === e.name &&
      declares &&
      hasModifier(e.unit.stmt, SyntaxKind.ExportKeyword) &&
      !hasModifier(e.unit.stmt, SyntaxKind.DefaultKeyword)
    ) {
      for (const u of declarationsBeside.get(e.unit) ?? [e.unit]) keepsExport.add(u);
    } else {
      exportList.push({ text: `export { ${name} as ${e.name} };`, at: e.at });
    }
  }
  const dropsExport = new Set<Unit>();
  for (const e of entryExports) {
    if (e.unit.file !== entry) continue;
    if (book.emittedName(e.unit, e.declared) !== e.name) {
      for (const u of declarationsBeside.get(e.unit) ?? [e.unit]) dropsExport.add(u);
    }
  }
  return { keepsExport, dropsExport, exportList };
}
