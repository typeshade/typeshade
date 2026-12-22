import ts from 'typescript';
import { TS_CODES, type TsCode } from './codes.js';
import type { SourceSpan } from '../../core/ir/span.js';
import { isNumericSuffixAt, numericSuffixesOf, numericSuffixMessage } from './numeric-suffix.js';

/**
 * A source diagnostic produced while TypeShade analyzes or compiles TypeScript shader code.
 *
 * `line`/`character` are one-based (external consumers, including `language-service.ts`, read
 * these) and mark the start of the offending node. `start`/`length` are UTF-16 offsets into the
 * file — `node.getStart(sourceFile)` and `node.getEnd() - node.getStart(sourceFile)` — so an
 * editor can underline the whole node rather than a single character; `endLine`/`endCharacter`
 * are the one-based position of `start + length`, in the same convention as `line`/`character`.
 * A diagnostic with no node behind it (a missing directive, a whole-module backend failure) uses
 * the file's first statement as its span, or `start: 0, length: 0` when the file has none — see
 * `makeDiagnostic` in `diagnostic.ts`.
 */
export interface TsCompilerDiagnostic {
  readonly message: string;
  readonly fileName: string;
  readonly line: number;
  readonly character: number;
  readonly category: 'error' | 'warning' | 'message';
  readonly code?: string;
  /** UTF-16 offset where the diagnostic's span begins. */
  readonly start: number;
  /** Length of the diagnostic's span, in UTF-16 code units. */
  readonly length: number;
  /** One-based line of the position `start + length`. */
  readonly endLine: number;
  /** One-based character of the position `start + length`. */
  readonly endCharacter: number;
}

function diagnosticForSpan(
  sourceFile: ts.SourceFile,
  start: number,
  end: number,
  message: string,
  code: TsCode,
  category: TsCompilerDiagnostic['category'],
): TsCompilerDiagnostic {
  const startPos = sourceFile.getLineAndCharacterOfPosition(start);
  const endPos = sourceFile.getLineAndCharacterOfPosition(end);
  return {
    message,
    fileName: sourceFile.fileName,
    line: startPos.line + 1,
    character: startPos.character + 1,
    endLine: endPos.line + 1,
    endCharacter: endPos.character + 1,
    category,
    code,
    start,
    length: end - start,
  };
}

export function makeDiagnostic(
  sourceFile: ts.SourceFile,
  node: ts.Node | undefined,
  message: string,
  code: TsCode,
  category: TsCompilerDiagnostic['category'] = 'error',
): TsCompilerDiagnostic {
  const fallback = sourceFile.statements[0];
  const start = node ? node.getStart(sourceFile) : (fallback?.getStart(sourceFile) ?? 0);
  const end = node ? node.getEnd() : (fallback?.getEnd() ?? start);
  return diagnosticForSpan(sourceFile, start, end, message, code, category);
}

export function diagnosticAtSpan(
  sourceFile: ts.SourceFile,
  span: SourceSpan | undefined,
  fallback: ts.Node | undefined,
  message: string,
  code: TsCode,
  category: TsCompilerDiagnostic['category'] = 'error',
): TsCompilerDiagnostic {
  if (span === undefined) return makeDiagnostic(sourceFile, fallback, message, code, category);
  return diagnosticForSpan(
    sourceFile,
    span.start,
    span.start + span.length,
    message,
    code,
    category,
  );
}

export function makeSpanDiagnostic(
  sourceFile: ts.SourceFile,
  start: number,
  length: number,
  message: string,
  code: TsCode,
  category: TsCompilerDiagnostic['category'] = 'error',
): TsCompilerDiagnostic {
  return diagnosticForSpan(sourceFile, start, start + length, message, code, category);
}

export function backendDiagnostic(
  sourceFile: ts.SourceFile,
  error: unknown,
  category: TsCompilerDiagnostic['category'] = 'error',
): TsCompilerDiagnostic {
  return makeDiagnostic(
    sourceFile,
    undefined,
    `Backend emit failed: ${error instanceof Error ? error.message : String(error)}`,
    TS_CODES.BACKEND,
    category,
  );
}

export function syntaxDiagnostics(sourceFile: ts.SourceFile): TsCompilerDiagnostic[] {
  const suffixes = numericSuffixesOf(sourceFile);
  const parsed = parseDiagnosticsOf(sourceFile)
    .filter((d) => !isNumericSuffixAt(sourceFile, d.start ?? -1))
    .map((d) => {
      const start = Math.min(d.start ?? 0, sourceFile.text.length);
      const end = Math.min(start + (d.length ?? 0), sourceFile.text.length);
      return diagnosticForSpan(
        sourceFile,
        start,
        end,
        ts.flattenDiagnosticMessageText(d.messageText, ' '),
        TS_CODES.SYNTAX,
        categoryOf(d.category),
      );
    });
  const refused = suffixes.map((suffix) =>
    diagnosticForSpan(
      sourceFile,
      suffix.literalStart,
      suffix.suffixStart + 1,
      numericSuffixMessage(sourceFile, suffix),
      TS_CODES.UNSUPPORTED,
      'error',
    ),
  );
  return [...parsed, ...refused, ...stringExportNames(sourceFile)];
}

function stringExportNames(sourceFile: ts.SourceFile): TsCompilerDiagnostic[] {
  return sourceFile.statements
    .filter(ts.isExportDeclaration)
    .flatMap((s) =>
      s.exportClause !== undefined && ts.isNamedExports(s.exportClause)
        ? s.exportClause.elements
        : [],
    )
    .filter((e) => ts.isStringLiteral(e.name))
    .map((e) =>
      makeDiagnostic(
        sourceFile,
        e.name,
        `An export under a string name, ${e.name.getText(sourceFile)}, is not supported yet: name the export with an identifier, as in "export { f as g }".`,
        TS_CODES.UNSUPPORTED,
      ),
    );
}

function categoryOf(category: ts.DiagnosticCategory): TsCompilerDiagnostic['category'] {
  switch (category) {
    case ts.DiagnosticCategory.Error:
      return 'error';
    case ts.DiagnosticCategory.Warning:
      return 'warning';
    default:
      return 'message';
  }
}

function parseDiagnosticsOf(sourceFile: ts.SourceFile): readonly ts.Diagnostic[] {
  const recorded = (sourceFile as unknown as { parseDiagnostics?: readonly ts.Diagnostic[] })
    .parseDiagnostics;
  if (recorded) return recorded;
  const host: ts.CompilerHost = {
    getSourceFile: (name) => (name === sourceFile.fileName ? sourceFile : undefined),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => {},
    getCurrentDirectory: () => '',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (name) => name === sourceFile.fileName,
    readFile: () => undefined,
  };
  return ts
    .createProgram([sourceFile.fileName], { noResolve: true, noLib: true, types: [] }, host)
    .getSyntacticDiagnostics(sourceFile);
}

export function dropRepeatedDiagnostics(diagnostics: TsCompilerDiagnostic[]): void {
  const seen = new Set<string>();
  let kept = 0;
  for (const d of diagnostics) {
    const key = [d.fileName, d.start, d.length, d.code ?? '', d.message].join('\u0000');
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics[kept++] = d;
  }
  diagnostics.length = kept;
}

export function sortDiagnosticsByPosition(diagnostics: TsCompilerDiagnostic[]): void {
  const file = diagnostics[0]?.fileName;
  if (diagnostics.some((d) => d.fileName !== file)) return;
  diagnostics.sort((a, b) => a.start - b.start || a.length - b.length);
}

export function sortFileDiagnosticsByPosition(
  diagnostics: TsCompilerDiagnostic[],
  fileName: string,
): void {
  const slots: number[] = [];
  diagnostics.forEach((d, i) => {
    if (d.fileName === fileName) slots.push(i);
  });
  const own = slots
    .map((i) => diagnostics[i]!)
    .sort((a, b) => a.start - b.start || a.length - b.length);
  slots.forEach((slot, i) => {
    diagnostics[slot] = own[i]!;
  });
}

export interface DiagnosticSite {
  readonly fileName: string;
  readonly start: number;
  readonly length: number;
  readonly line: number;
  readonly character: number;
  readonly endLine: number;
  readonly endCharacter: number;
}

const USES = new WeakMap<TsCompilerDiagnostic, { start: number; end: number }[]>();
const RELATED = new WeakMap<TsCompilerDiagnostic, readonly DiagnosticSite[]>();

export function noteUse(
  diagnostic: TsCompilerDiagnostic,
  use: ts.Node | undefined,
  sourceFile: ts.SourceFile,
): void {
  if (use === undefined) return;
  const uses = USES.get(diagnostic) ?? [];
  uses.push({ start: use.getStart(sourceFile), end: use.getEnd() });
  USES.set(diagnostic, uses);
}

export function usesOf(
  diagnostic: TsCompilerDiagnostic,
): readonly { readonly start: number; readonly end: number }[] {
  return USES.get(diagnostic) ?? [];
}

export function keepUses(copy: TsCompilerDiagnostic, diagnostic: TsCompilerDiagnostic): void {
  const uses = USES.get(diagnostic);
  if (uses !== undefined) USES.set(copy, [...uses]);
  setCauses(copy, causesOf(diagnostic));
}

export interface CauseSite {
  readonly fileName: string;
  readonly start: number;
  readonly length: number;
}

const CAUSES = new WeakMap<TsCompilerDiagnostic, readonly CauseSite[]>();

export function noteCauses(
  diagnostic: TsCompilerDiagnostic,
  causes: readonly ts.Node[],
  sourceFile: ts.SourceFile,
): void {
  setCauses(
    diagnostic,
    causes.map((cause) => ({
      fileName: sourceFile.fileName,
      start: cause.getStart(sourceFile),
      length: cause.getWidth(sourceFile),
    })),
  );
}

export function setCauses(diagnostic: TsCompilerDiagnostic, causes: readonly CauseSite[]): void {
  if (causes.length > 0) CAUSES.set(diagnostic, causes);
}

export function causesOf(diagnostic: TsCompilerDiagnostic): readonly CauseSite[] {
  return CAUSES.get(diagnostic) ?? [];
}

export function withMessage(
  diagnostic: TsCompilerDiagnostic,
  message: string,
): TsCompilerDiagnostic {
  const said = { ...diagnostic, message };
  keepUses(said, diagnostic);
  return said;
}

export function setRelatedSites(
  diagnostic: TsCompilerDiagnostic,
  sites: readonly DiagnosticSite[],
): void {
  if (sites.length > 0) RELATED.set(diagnostic, sites);
}

export function relatedSitesOf(diagnostic: TsCompilerDiagnostic): readonly DiagnosticSite[] {
  return RELATED.get(diagnostic) ?? [];
}

export interface CycleMemberSpan {
  readonly start: number;
  readonly length: number;
}

const cycleMembers = new WeakMap<TsCompilerDiagnostic, readonly CycleMemberSpan[]>();

export function noteCycleMembers(
  diagnostic: TsCompilerDiagnostic,
  members: readonly (ts.Node | undefined)[],
): TsCompilerDiagnostic {
  const spans: CycleMemberSpan[] = [];
  for (const m of members) {
    if (m === undefined) continue;
    const file = m.getSourceFile();
    spans.push({ start: m.getStart(file), length: m.getWidth(file) });
  }
  cycleMembers.set(diagnostic, spans);
  return diagnostic;
}

export const cycleMembersOf = (diagnostic: TsCompilerDiagnostic): readonly CycleMemberSpan[] =>
  cycleMembers.get(diagnostic) ?? [];
