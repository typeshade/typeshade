import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import { TYPE_DOCS } from '../docs.js';
import { offsetAt, positionAt } from '../positions.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeRange, TypeshadeSemanticToken } from '../types.js';
import { collectOverlay, type Overlay } from './overlay.js';
import { symbolTokens, type SymbolToken } from './symbol-tokens.js';
import { syntaxTokens } from './syntax-tokens.js';
import { TOKEN_TYPE_OF_KIND } from './token-kinds.js';
import type { TextWindow, TokenDraft } from './token-draft.js';

function refinedToken(
  token: SymbolToken,
  overlay: Overlay,
  resourceNames: ReadonlySet<string>,
): TokenDraft {
  const { start, length } = token;
  if (overlay.decoratorStarts.has(start))
    return { start, length, type: 'decorator', modifiers: [] };
  const base = TOKEN_TYPE_OF_KIND[token.kind];
  const modifiers = [...token.modifiers];
  const isType = base === 'type' || base === 'struct';
  const gpu = isType && token.library && TYPE_DOCS[token.name] !== undefined;
  if (gpu) modifiers.push('gpu');
  if (base === 'function' && overlay.entryNameStarts.has(start)) modifiers.push('entry');
  const type = gpu
    ? 'type'
    : base === 'variable' && resourceNames.has(token.name)
      ? 'resource'
      : base;
  return { start, length, type, modifiers };
}

export function getSemanticTokens(
  view: ProgramView,
  uri: string,
  analysis: CompileTsSourceResult,
  range?: TypeshadeRange,
): readonly TypeshadeSemanticToken[] {
  const sourceFile = view.sourceFile(uri);
  if (sourceFile === undefined) return [];
  const { text } = sourceFile;
  const window: TextWindow = range
    ? { lo: offsetAt(text, range.start), hi: offsetAt(text, range.end) }
    : { lo: 0, hi: text.length };
  const overlay = collectOverlay(sourceFile);
  const resourceNames = new Set(analysis.bindings.map((binding) => binding.name));
  const drafts = [
    ...syntaxTokens(sourceFile, window, overlay.builtinStringStarts),
    ...symbolTokens(view, sourceFile, window).map((token) =>
      refinedToken(token, overlay, resourceNames),
    ),
    ...overlay.builtinTokens.filter(
      (token) => token.start >= window.lo && token.start + token.length <= window.hi,
    ),
  ];
  return drafts
    .sort((a, b) => a.start - b.start)
    .map((draft) => {
      const { line, character } = positionAt(text, draft.start);
      return {
        line,
        character,
        length: draft.length,
        type: draft.type,
        modifiers: draft.modifiers,
      };
    });
}
