import { isQualifiedName } from 'typescript/ast/is';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import {
  builtinDeclarationSentence,
  unreadBuiltinDeclarations,
  type TypeNames,
} from '../type-map/builtin-declarations.js';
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
): ReadonlySet<string> {
  const names = linkedTypeNames(symbols);
  const refused = new Set<string>();
  for (const file of files) {
    for (const name of unreadBuiltinDeclarations(file.sf, names)) {
      refused.add(name.text);
      diagnostics.push(
        diagnosticInFile(file, name, builtinDeclarationSentence(name.text), TS_CODES.UNSUPPORTED),
      );
    }
  }
  return refused;
}
