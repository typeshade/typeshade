// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Identifier, Statement } from 'typescript/ast';
import { isImportDeclaration } from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import { declaredBy, meet, type Meaning } from '../duplicate-names/declared.js';
import { clashesOfFile, type Clash, type NameMistake } from '../duplicate-names/refuse.js';
import type { LinkProject } from './link-project.js';
import type { LinkSymbols } from './link-symbols.js';
import { importBindings, isHostName, topStatementOf } from './statements.js';
import type { ProgramFile } from './types.js';

type MeaningOfImport = (id: Identifier) => Meaning | undefined;

function importMeanings(
  link: LinkProject,
  symbols: LinkSymbols,
  file: ProgramFile,
): MeaningOfImport {
  const plain = new Set(
    file.sf.statements.filter((s) => link.plain.has(s)).flatMap(importBindings),
  );
  return (id) => {
    if (plain.has(id)) return { value: true, type: false };
    const symbol = symbols.symbolAt(id);
    const target = symbol && symbols.resolveAlias(symbol);
    if (target === undefined || target === symbol) return undefined;
    return {
      value: (target.flags & SymbolFlags.Value) !== 0,
      type: (target.flags & SymbolFlags.Type) !== 0,
    };
  };
}

function importClashes(
  link: LinkProject,
  symbols: LinkSymbols,
  file: ProgramFile,
): readonly NameMistake[] {
  const meaningOf = importMeanings(link, symbols, file);
  const imported = new Map<string, Identifier>();
  const found: NameMistake[] = [];
  for (const statement of file.sf.statements) {
    if (!isImportDeclaration(statement) || link.refused.has(statement)) continue;
    for (const id of importBindings(statement)) {
      if (!imported.has(id.text)) imported.set(id.text, id);
      else
        found.push({
          at: id,
          sentence: `"${id.text}" is imported twice; one module-scope name means one thing. Remove one import, or give one another name.`,
        });
    }
  }
  const told = new Set<string>();
  for (const statement of file.sf.statements)
    for (const { name, shown, meaning } of declaredBy(statement, true)) {
      const id = imported.get(name.text);
      const taken = id && !isHostName(statement, name) ? meaningOf(id) : undefined;
      if (taken === undefined || !meet(taken, meaning) || told.has(name.text)) continue;
      told.add(name.text);
      found.push({
        at: name,
        sentence:
          `"${name.text}" is imported and is declared as ${shown}; one module-scope name means ` +
          `one thing. Rename ${shown.replace(/^an? /, 'the ')}, or import "${name.text}" under ` +
          `another name.`,
      });
    }
  return found;
}

export const clashesOfFiles = (
  link: LinkProject,
  symbols: LinkSymbols,
  holds: (file: ProgramFile, statement: Statement) => boolean,
): readonly Clash[] =>
  link.files.flatMap((file) =>
    clashesOfFile(file.sf, file.name, importClashes(link, symbols, file)).filter(({ at }) =>
      holds(file, topStatementOf(at)!),
    ),
  );
