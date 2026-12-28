import { SyntaxKind } from 'typescript/ast';
import type { Node } from 'typescript/ast';
import { isExportDeclaration, isNamedExports } from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import type { LinkSymbols } from './link-symbols.js';
import { declaredNames, hasModifier } from './statements.js';
import type { ProgramFile, Unit } from './types.js';
import type { Units } from './units.js';

export interface ExportRef {
  readonly name: string;
  readonly unit: Unit;
  readonly declared: string;
  readonly at: Node;
}

export function collectEntryExports(
  entry: ProgramFile,
  refused: ReadonlySet<Node>,
  symbols: LinkSymbols,
  units: Units,
): ExportRef[] {
  const entryExports: ExportRef[] = [];
  const addExport = (name: string, symbol: Symbol | undefined, at: Node): void => {
    if (symbol === undefined || name === 'default') return;
    const target = symbols.resolveAlias(symbol);
    if (target === undefined || entryExports.some((e) => e.name === name)) return;
    const value = units.topNameOf(target);
    const type = units.topNameOf(target, 'type');
    for (const top of new Set([value?.unit === type?.unit ? undefined : value, type]))
      if (top !== undefined) entryExports.push({ name, unit: top.unit, declared: top.name, at });
  };
  for (const s of entry.sf.statements) {
    if (isExportDeclaration(s)) {
      if (refused.has(s)) continue;
      if (s.exportClause === undefined) {
        const moduleSymbol =
          s.moduleSpecifier === undefined ? undefined : symbols.symbolAt(s.moduleSpecifier);
        if (moduleSymbol === undefined) continue;
        for (const e of symbols.exportsOf(moduleSymbol)) addExport(e.name, e, s);
      } else if (isNamedExports(s.exportClause)) {
        for (const e of s.exportClause.elements) {
          addExport(e.name.text, symbols.symbolAt(e.propertyName ?? e.name), e);
          if (s.moduleSpecifier === undefined) {
            addExport(e.name.text, symbols.exportTargetOf(e), e);
          }
        }
      }
      continue;
    }
    if (!hasModifier(s, SyntaxKind.ExportKeyword)) continue;
    if (hasModifier(s, SyntaxKind.DefaultKeyword)) continue;
    for (const n of declaredNames(s)) addExport(n.text, symbols.symbolAt(n), n);
  }
  return entryExports;
}
