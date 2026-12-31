// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { Identifier } from 'typescript/ast';
import { isImportDeclaration } from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { declaredBy, meet, type Meaning } from '../duplicate-names/declared.js';
import { unevenExportsIn, type NameMistake } from '../duplicate-names/refuse.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkProject } from './link-project.js';
import type { LinkSymbols } from './link-symbols.js';
import { importBindings, isHostName } from './statements.js';
import type { ProgramFile } from './types.js';

type MeaningOfImport = (id: Identifier) => Meaning | undefined;

function importMeanings(
  link: LinkProject,
  symbols: LinkSymbols,
  file: ProgramFile,
): MeaningOfImport {
  const plain = new Set(
    file.sf.statements.filter((s) => link.plain.has(s)).flatMap((s) => importBindings(s)),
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
          sentence: `"${id.text}" is imported twice; one module-scope name means one thing. Remove one import, or write "${id.text} as" with another name.`,
        });
    }
  }
  for (const statement of file.sf.statements)
    for (const { name, shown, meaning } of declaredBy(statement, true)) {
      const id = imported.get(name.text);
      const taken = id && !isHostName(statement, name) ? meaningOf(id) : undefined;
      if (taken === undefined || !meet(taken, meaning)) continue;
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

export function refuseImportClashes(
  link: LinkProject,
  symbols: LinkSymbols,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const file of link.files)
    for (const { at, sentence } of [
      ...importClashes(link, symbols, file),
      ...unevenExportsIn(file.sf),
    ])
      diagnostics.push(diagnosticInFile(file, at, sentence, TS_CODES.DUPLICATE_SYMBOL));
}
