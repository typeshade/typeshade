import { isQualifiedName } from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { unreadBuiltinDeclarations, type TypeNames } from '../type-map/builtin-declarations.js';
import { diagnosticInFile } from './host-diagnostic.js';
import type { LinkSymbols } from './link-symbols.js';
import type { ProgramFile } from './types.js';

function linkedTypeNames(symbols: LinkSymbols): TypeNames {
  return {
    declarationOf: (name) => {
      const symbol = symbols.symbolAt(isQualifiedName(name) ? name.right : name);
      const target = symbol === undefined ? undefined : symbols.resolveAlias(symbol);
      return target === undefined ? undefined : symbols.declarationsOf(target)[0];
    },
  };
}

export function refuseLinkedDeclarations(
  files: readonly ProgramFile[],
  symbols: LinkSymbols,
  diagnostics: TsCompilerDiagnostic[],
): ReadonlyMap<string, boolean> {
  const names = linkedTypeNames(symbols);
  const refused = new Map<string, boolean>();
  for (const file of files) {
    for (const { name, sentence, code, collides } of unreadBuiltinDeclarations(file.sf, names)) {
      refused.set(name.text, collides || refused.get(name.text) === true);
      diagnostics.push(diagnosticInFile(file, name, sentence, code));
    }
  }
  return refused;
}
