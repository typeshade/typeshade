import { mapToOriginal, type ProjectionLookup } from '../projection.js';
import { isInsertedLiteral, withWrittenSentences } from '../projection/inserted-text.js';
import { withoutMarks } from '../projection/hidden-members.js';
import { asShown, withShownTypes } from '../projection/shown-types.js';
import type { TypeshadeDiagnostic, TypeshadePosition } from '../types.js';
import type { TypeshadeLanguageService } from './types.js';

type Signature = NonNullable<
  ReturnType<TypeshadeLanguageService['getSignatureHelp']>
>['signatures'][number];

const writtenSignature = (signature: Signature): Signature => ({
  ...signature,
  label: asShown(signature.label),
  parameters: signature.parameters.map((p) => ({ ...p, label: asShown(p.label) })),
});

export function projected(
  inner: TypeshadeLanguageService,
  lookup: ProjectionLookup,
): TypeshadeLanguageService {
  const into = (uri: string, position: TypeshadePosition): TypeshadePosition =>
    lookup(uri)?.toProjectedPosition(position) ?? position;
  const back = <T>(uri: string, value: T): T => mapToOriginal(value, uri, lookup);
  const written = (found: readonly TypeshadeDiagnostic[]): readonly TypeshadeDiagnostic[] => {
    const uris = [...new Set(found.map((d) => d.uri))];
    const lists = new Map(
      uris.map((uri) => {
        const own = found.filter((d) => d.uri === uri);
        return [
          uri,
          withWrittenSentences(own, lookup(uri)?.writtenSentences ?? (() => [])).values(),
        ];
      }),
    );
    return found
      .map((d) => lists.get(d.uri)?.next().value ?? d)
      .map((d) => ({
        ...d,
        message: d.source === 'typescript' ? withShownTypes(d.message) : withoutMarks(d.message),
      }));
  };
  return {
    openDocument: (uri, text, version) => inner.openDocument(uri, text, version),
    updateDocument: (uri, text, version) => inner.updateDocument(uri, text, version),
    closeDocument: (uri) => inner.closeDocument(uri),
    getDiagnostics: (uri) => written(back(uri, inner.getDiagnostics(uri))),
    getCompletions: (uri, position) => {
      const projection = lookup(uri);
      const offered = back(uri, inner.getCompletions(uri, into(uri, position))).map((c) =>
        c.detail === undefined ? c : { ...c, detail: asShown(c.detail) },
      );
      if (projection === undefined || projection.isIdentity) return offered;
      const offset = projection.originalOffsetAt(position);
      return offered.filter((c) => !isInsertedLiteral(c.label, offset, projection.insertions));
    },
    getHover: (uri, position) => {
      const hover = back(uri, inner.getHover(uri, into(uri, position)));
      return hover && { ...hover, contents: asShown(hover.contents) };
    },
    getDefinition: (uri, position) => back(uri, inner.getDefinition(uri, into(uri, position))),
    getReferences: (uri, position, options) =>
      back(uri, inner.getReferences(uri, into(uri, position), options)),
    getDocumentSymbols: (uri) => back(uri, inner.getDocumentSymbols(uri)),
    getSignatureHelp: (uri, position) => {
      const help = back(uri, inner.getSignatureHelp(uri, into(uri, position)));
      return help && { ...help, signatures: help.signatures.map(writtenSignature) };
    },
    prepareRename: (uri, position) => back(uri, inner.prepareRename(uri, into(uri, position))),
    rename: (uri, position, newName) => {
      const edits = inner.rename(uri, into(uri, position), newName);
      return Object.fromEntries(Object.entries(edits).map(([u, list]) => [u, back(u, list)]));
    },
    getSemanticTokens: (uri, range) => {
      const tokens = inner.getSemanticTokens(
        uri,
        range && { start: into(uri, range.start), end: into(uri, range.end) },
      );
      const projection = lookup(uri);
      const written = projection ? tokens.filter((t) => !projection.isInserted(t)) : tokens;
      return back(uri, written);
    },
    getCompiledOutput: (uri, target) => {
      const output = back(uri, inner.getCompiledOutput(uri, target));
      return output && { ...output, diagnostics: written(output.diagnostics) };
    },
    positionAt: (uri, offset) =>
      lookup(uri)?.originalPositionAt(offset) ?? inner.positionAt(uri, offset),
    offsetAt: (uri, position) =>
      lookup(uri)?.originalOffsetAt(position) ?? inner.offsetAt(uri, position),
  };
}
