import { isAbstractDivisionRefusal } from '../compiler/ts/abstract-const.js';
import { compile, type CompileResult } from '../compiler/ts/compile.js';
import { asksForAnEmitChoice, relatedSitesOf } from '../compiler/ts/diagnostic.js';
import { entriesWithNoGlsl } from './check/entry-glsl.js';
import { TS_CODES } from '../compiler/ts/codes.js';
import type { TsCompilerDiagnostic } from '../compiler/ts/source-file.js';
import {
  createTypeshadeLanguageService,
  importHooksOf,
  type TypeshadeLanguageService,
} from './service.js';
import { parseSourceFile } from '../compiler/ts/program/source-file.js';
import { resolveSpecifierFile } from '../compiler/ts/specifier.js';
import { importSpecifiersOf } from './service/import-specifiers.js';
import { isTypeshadeSource } from '../compiler/ts/source-file.js';
import type { TypeshadeDiagnostic } from './types.js';

/** One file to check.
 *
 *  Exported from `typeshade/language-service`. */
export interface CheckDocument {
  /** The name the file is reported under: a path relative to the working directory. */
  readonly path: string;
  /** The document's identity inside the language service, and the name its imports resolve
   *  against: an absolute path when the host has one, otherwise `path` itself. */
  readonly uri: string;
  readonly text: string;
}

/** How one check is set up.
 *
 *  Exported from `typeshade/language-service`. */
export interface CheckOptions {
  /** Reads an imported file the caller did not hand in, by the uri an import resolves to, and
   *  a package's `package.json`, which the resolution reads to find a package. Omitted, an
   *  import of a file outside the checked set is reported as unresolved. */
  readonly readDocument?: ((uri: string) => string | undefined) | undefined;
  /** Also report the deprecation warnings `compile({ deprecations: true })` reports (Rule
   *  13.10). No window is open today, so it adds nothing. */
  readonly deprecations?: boolean | undefined;
}

/** One diagnostic as the command reports it: one-based lines and columns, as `tsc` and
 *  `TsCompilerDiagnostic` print them, and the UTF-16 span they are derived from.
 *
 *  Exported from `typeshade/language-service`. */
export interface CheckDiagnostic {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  /** UTF-16 offset of the span's start in the file. */
  readonly offset: number;
  /** Length of the span in UTF-16 code units. */
  readonly length: number;
  readonly severity: 'error' | 'warning' | 'info';
  /** `TS8003` for a TypeShade diagnostic, `TS2322` for a TypeScript one. */
  readonly code: string;
  /** Which half of the pipeline raised it: the TypeShade compiler, or TypeScript's checker over
   *  the ambient lib. */
  readonly source: 'typeshade' | 'typescript';
  readonly message: string;
}

/** Everything one check found, in file order and, within a file, in document order.
 *
 *  Exported from `typeshade/language-service`. */
export interface CheckReport {
  readonly files: readonly string[];
  readonly diagnostics: readonly CheckDiagnostic[];
  readonly errors: number;
  readonly warnings: number;
}

function lineColumnAt(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}

function fromService(doc: CheckDocument, d: TypeshadeDiagnostic): CheckDiagnostic {
  return {
    file: doc.path,
    line: d.range.start.line + 1,
    column: d.range.start.character + 1,
    endLine: d.range.end.line + 1,
    endColumn: d.range.end.character + 1,
    offset: d.span.start,
    length: d.span.length,
    severity: d.severity === 'error' || d.severity === 'warning' ? d.severity : 'info',
    code: typeof d.code === 'number' ? `TS${d.code}` : d.code,
    source: d.source,
    message: d.message,
  };
}

function fromCompiler(doc: CheckDocument, d: TsCompilerDiagnostic): CheckDiagnostic {
  const start = lineColumnAt(doc.text, d.start);
  const end = lineColumnAt(doc.text, d.start + d.length);
  return {
    file: doc.path,
    line: start.line,
    column: start.column,
    endLine: end.line,
    endColumn: end.column,
    offset: d.start,
    length: d.length,
    severity: d.category === 'message' ? 'info' : d.category,
    code: d.code ?? TS_CODES.UNSUPPORTED,
    source: 'typeshade',
    message: d.message,
  };
}

const sameReport = (a: CheckDiagnostic, b: CheckDiagnostic): boolean =>
  a.code === b.code && a.offset === b.offset && a.length === b.length;

/**
 * One document's diagnostics, as `typeshade check` reports them: `service`'s merged list for
 * `doc.uri`, which the caller has opened in `service`, and then what the backends refuse, which
 * the service does not compute. Where `compile()` only asks which entry to emit, that is each
 * entry with no GLSL. In document order.
 *
 * For a tool that keeps one service and its documents open across requests, so that an import
 * resolves against the documents it holds: an editor host, or the MCP server of this
 * repository. `checkDocuments` is this over a service of its own.
 *
 * Exported from `typeshade/language-service`.
 */
export function checkOpenDocument(
  service: TypeshadeLanguageService,
  doc: CheckDocument,
  options: Pick<CheckOptions, 'deprecations'> = {},
): CheckDiagnostic[] {
  return checkOpen(service, doc, options);
}

interface CheckListeners {
  readonly elsewhere?: (d: TsCompilerDiagnostic) => void;
  readonly compiledAs?: ((uri: string, result: CompileResult) => void) | undefined;
}

function checkOpen(
  service: TypeshadeLanguageService,
  doc: CheckDocument,
  options: Pick<CheckOptions, 'deprecations'>,
  { elsewhere, compiledAs }: CheckListeners = {},
): CheckDiagnostic[] {
  const found = service
    .getDiagnostics(doc.uri)
    .filter((d) => d.uri === doc.uri)
    .map((d) => fromService(doc, d));
  const compiled = compile(doc.text, {
    fileName: doc.uri,
    ...importHooksOf(service),
    ...(options.deprecations === true ? { deprecations: true } : {}),
  });
  compiledAs?.(doc.uri, compiled);
  const refused: CheckDiagnostic[] = [];
  for (const d of compiled.diagnostics) {
    if (isAbstractDivisionRefusal(d) && relatedSitesOf(d).length > 0) elsewhere?.(d);
    if (d.code !== TS_CODES.BACKEND) continue;
    if (d.fileName !== doc.uri) continue;
    const row = fromCompiler(doc, d);
    if (asksForAnEmitChoice(d))
      for (const refusal of entriesWithNoGlsl(compiled.module))
        refused.push({ ...row, message: `Backend emit failed: ${refusal}` });
    else if (!found.some((f) => sameReport(f, row))) found.push(row);
  }
  return [...found, ...refused].sort((a, b) => a.offset - b.offset || a.length - b.length);
}

/**
 * Checks every document and returns what was found.
 *
 * Each document is analysed on its own: it is opened in the service, read, and closed before
 * the next one opens. A `"use typeshade"` file with no `import` or `export` is a TypeScript
 * SCRIPT, whose top-level names are global, so two such files open in one program would report
 * each other's `class VsOut` as a duplicate — a diagnostic about the check, not about either
 * file. One service still serves them all, so the ambient lib is parsed once.
 *
 * A shader module a document imports is checked too, once, under its own path, whether or not
 * it was handed in: a program is the file and what it imports (Rule 3.9), and a mistake in an
 * imported file is that file's to report.
 *
 * Exported from `typeshade/language-service`.
 */
export function checkDocuments(
  docs: readonly CheckDocument[],
  options: CheckOptions = {},
): CheckReport {
  return checkDocumentsIn(
    createTypeshadeLanguageService(
      options.readDocument === undefined ? {} : { readDocument: options.readDocument },
    ),
    docs,
    options,
  );
}

export function checkDocumentsIn(
  service: TypeshadeLanguageService,
  docs: readonly CheckDocument[],
  options: CheckOptions = {},
  compiledAs?: CheckListeners['compiledAs'],
): CheckReport {
  const diagnostics: CheckDiagnostic[] = [];
  const queue = [...docs];
  const queued = new Set(docs.map((d) => d.uri));
  // Why: the mismatch an imported file raises alone around a refused `/` is the same mistake as
  // the refusal on the read that makes it one (change 0134, #1186), and `compile()` reports it once
  // (Rule 12.4). No program reaches this removal in a test.
  const elsewhere: TsCompilerDiagnostic[] = [];
  for (let i = 0; i < queue.length; i++) {
    const doc = queue[i]!;
    service.openDocument(doc.uri, doc.text);
    diagnostics.push(
      ...checkOpen(service, doc, options, { elsewhere: (d) => elsewhere.push(d), compiledAs }),
    );
    service.closeDocument(doc.uri);
    for (const imported of importedDocuments(doc, options.readDocument)) {
      if (queued.has(imported.uri)) continue;
      queued.add(imported.uri);
      queue.push(imported);
    }
  }
  for (const d of elsewhere) {
    for (const site of relatedSitesOf(d)) {
      const doc = queue.find((q) => q.uri === site.fileName);
      if (doc === undefined) continue;
      for (let i = diagnostics.length - 1; i >= 0; i--) {
        const f = diagnostics[i]!;
        if (
          f.file === doc.path &&
          f.code === TS_CODES.TYPE_MISMATCH &&
          f.severity === 'error' &&
          f.offset <= site.start &&
          f.offset + f.length >= site.start + site.length &&
          !isAbstractDivisionRefusal(f)
        )
          diagnostics.splice(i, 1);
      }
    }
  }
  return {
    files: queue.map((d) => d.path),
    diagnostics,
    errors: diagnostics.filter((d) => d.severity === 'error').length,
    warnings: diagnostics.filter((d) => d.severity === 'warning').length,
  };
}

export function checkAndCompile(
  service: TypeshadeLanguageService,
  doc: CheckDocument,
  options: CheckOptions = {},
): { readonly report: CheckReport; readonly compiled: CompileResult } {
  let compiled: CompileResult | undefined;
  const report = checkDocumentsIn(service, [doc], options, (uri, result) => {
    if (uri === doc.uri) compiled = result;
  });
  return { report, compiled: compiled! };
}

function importedDocuments(
  doc: CheckDocument,
  readDocument: CheckOptions['readDocument'],
): CheckDocument[] {
  if (readDocument === undefined) return [];
  const base = doc.uri.endsWith(doc.path) ? doc.uri.slice(0, doc.uri.length - doc.path.length) : '';
  const out: CheckDocument[] = [];
  const seen = new Set([doc.uri]);
  const visit = (uri: string, text: string): void => {
    for (const specifier of importSpecifiersOf(parseSourceFile(uri, text))) {
      const dep = resolveSpecifierFile(uri, specifier, readDocument);
      if (dep === undefined || seen.has(dep)) continue;
      seen.add(dep);
      const depText = readDocument(dep);
      if (depText === undefined || !isTypeshadeSource(depText)) continue;
      const path = base !== '' && dep.startsWith(base) ? dep.slice(base.length) : dep;
      out.push({ path, uri: dep, text: depText });
      visit(dep, depText);
    }
  };
  visit(doc.uri, doc.text);
  return out;
}
