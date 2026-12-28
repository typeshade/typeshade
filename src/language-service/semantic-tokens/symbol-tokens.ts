import type { SourceFile } from 'typescript/ast';
import { namesLibraryType } from '../hover/library-type.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSemanticTokenModifier } from '../types.js';
import { isRightSideOfAccess } from './access-position.js';
import { collectIdentifiers, symbolsOf } from './identifier-symbols.js';
import { kindOfSymbol, type SymbolTokenKind } from './token-kinds.js';
import type { TextWindow } from './token-draft.js';
import { modifiersOf } from './token-modifiers.js';
import { reclassifyByType } from './type-reclassification.js';

export interface SymbolToken {
  readonly start: number;
  readonly length: number;
  readonly name: string;
  readonly kind: SymbolTokenKind;
  readonly modifiers: readonly TypeshadeSemanticTokenModifier[];
  readonly library: boolean;
}

export function symbolTokens(
  view: ProgramView,
  sourceFile: SourceFile,
  window: TextWindow,
): SymbolToken[] {
  const identifiers = collectIdentifiers(sourceFile, window);
  const symbols = symbolsOf(view, identifiers);
  const first = identifiers.map((identifier, index) => {
    const symbol = symbols[index];
    const kind = symbol === undefined ? undefined : kindOfSymbol(view, symbol, identifier);
    return kind === 'parameter' && isRightSideOfAccess(identifier) ? 'property' : kind;
  });
  const final = reclassifyByType(view, identifiers, first);
  return identifiers.flatMap((identifier, index) => {
    const symbol = symbols[index];
    const kind = final[index];
    const firstKind = first[index];
    if (symbol === undefined || kind === undefined || firstKind === undefined) return [];
    const start = identifier.getStart(sourceFile);
    return [
      {
        start,
        length: identifier.end - start,
        name: identifier.text,
        kind,
        modifiers: modifiersOf(view, symbol, identifier, firstKind, kind),
        library: namesLibraryType(view, sourceFile, identifier, symbol),
      },
    ];
  });
}
