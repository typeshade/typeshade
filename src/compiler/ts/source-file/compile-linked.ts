import type { SourceFile } from 'typescript/ast';
import { projectedReaderOf } from '../abstract-const.js';
import { withSourceUnit } from '../program/compile-unit.js';
import type { ParsedSource, SourceUnit } from '../program/compile-unit.js';
import type { DeclaredSymbol, LoweredExpression } from '../symbols.js';
import {
  abstractConstTableOf,
  mapResultCopies,
  recordAbstractConstTable,
  resetResultCopies,
} from '../symbols.js';
import { TS_CODES } from '../codes.js';
import { sortFileDiagnosticsByPosition } from '../diagnostic.js';
import { linkProgram } from '../link.js';
import type { ImportHooks, LinkedProgram } from '../link/types.js';
import { resolveSpecifierFile } from '../specifier.js';
import { locateProgramErrors } from '../program-refusals.js';
import { carryRefusals } from '../semantic.js';
import { findUseTypeshadeDirective } from '../directive.js';
import { withLinkedOrigin, type LinkedOrigin } from '../written-context.js';
import { reportMisplacedDirective } from './misplaced-directive.js';
import { compileTsProgram } from '../source-file.js';
import type { CompileTsSourceResult, TsCompilerDiagnostic } from '../source-file.js';
import type { ProgramCompile, ProgramOptions } from './program-types.js';
import { markLinkedProjections } from './linked-projections.js';
import { remapSpans } from './remap-spans.js';

export interface LinkedCompile {
  readonly linked: LinkedProgram;
  readonly sourceFile: SourceFile;
  readonly symbols: readonly DeclaredSymbol[];
}

const linkedCompiles = new WeakMap<CompileTsSourceResult, LinkedCompile>();

export function linkedCompileOf(result: CompileTsSourceResult): LinkedCompile | undefined {
  return linkedCompiles.get(result);
}

const UNKNOWN_NAME_CODES: ReadonlySet<string> = new Set([
  TS_CODES.UNKNOWN_FN,
  TS_CODES.UNKNOWN_TYPE,
  TS_CODES.UNKNOWN_NAME,
]);

export function compileLinked(
  parsed: ParsedSource,
  options: ProgramOptions,
  diagnostics: TsCompilerDiagnostic[],
): ProgramCompile {
  const entry = parsed.sourceFile;
  const hooks: ImportHooks = {
    ...(options.readDocument ? { readDocument: options.readDocument } : {}),
    ...(options.resolveImport ? { resolveImport: options.resolveImport } : {}),
  };
  const linked = linkProgram(
    [{ fileName: parsed.hostName, text: entry.text }, ...(options.roots ?? [])],
    hooks,
  );
  diagnostics.push(...linked.diagnostics);
  const empty: CompileTsSourceResult = {
    hasDirective: true,
    funcs: [],
    diagnostics,
    sourceFile: entry,
    consts: [],
    bindings: [],
    structs: [],
    overrides: [],
    vars: [],
    enables: [],
    symbols: [],
    expressions: [],
  };
  if (linked.fatal) return { result: empty };
  for (const f of linked.files) {
    if (!f.kept) continue;
    const late = findUseTypeshadeDirective(f.sourceFile);
    if (late !== undefined) {
      reportMisplacedDirective(f.sourceFile, late, diagnostics);
    }
  }

  return withSourceUnit(linked.fileName, linked.source, (unit) =>
    compileLinkedText(unit, parsed, linked, options, diagnostics),
  );
}

function compileLinkedText(
  unit: SourceUnit,
  parsed: ParsedSource,
  linked: LinkedProgram,
  options: ProgramOptions,
  diagnostics: TsCompilerDiagnostic[],
): ProgramCompile {
  const entry = parsed.sourceFile;
  const sourceFile = unit.sourceFile;
  markLinkedProjections(
    sourceFile,
    entry,
    linked,
    options.readDocument === undefined ? undefined : projectedReaderOf(options.readDocument),
  );
  const origin: LinkedOrigin = {
    sourceFile,
    files: linked.files.map((f) => f.name),
    written: (start, end) => {
      const m = linked.map(start, end);
      return m && { file: m.file.name, text: m.file.sourceFile.text.slice(m.start, m.end) };
    },
  };
  const inner = withLinkedOrigin(
    origin,
    () =>
      compileTsProgram(linked.source, {
        ...options,
        unit,
        sourceFile: undefined,
        readDocument: undefined,
        resolveImport: undefined,
        roots: undefined,
      }).result,
  );

  const entryFile = linked.files[0]!;
  carryRefusals(sourceFile, entry, (start, end) => {
    const m = linked.map(start, end);
    return m !== undefined && m.file.name === entryFile.name ? m : undefined;
  });
  const mapDiagnostic = (d: TsCompilerDiagnostic): TsCompilerDiagnostic | undefined => {
    if (d.fileName !== linked.fileName) return d;
    const m = linked.map(d.start, d.start + d.length);
    const file = m?.file.sourceFile ?? entryFile.sourceFile;
    const start = m?.start ?? entry.statements[0]?.getStart(entry) ?? 0;
    const end = m?.end ?? entry.statements[0]?.getEnd() ?? start;
    if (
      m !== undefined &&
      d.code !== undefined &&
      UNKNOWN_NAME_CODES.has(d.code) &&
      linked.silenced.some(
        (u) =>
          u.file === m.file.name &&
          (u.start === start ||
            (u.start >= start && u.end <= end && d.message.includes(`"${u.name}"`))),
      )
    ) {
      return undefined;
    }
    const s = file.getLineAndCharacterOfPosition(start);
    const e = file.getLineAndCharacterOfPosition(end);
    return {
      ...d,
      fileName: m?.file.name ?? parsed.hostName,
      start,
      length: end - start,
      line: s.line + 1,
      character: s.character + 1,
      endLine: e.line + 1,
      endCharacter: e.character + 1,
    };
  };
  const located = locateProgramErrors({
    entry,
    linked,
    linkedSource: sourceFile,
    roots: new Set([parsed.hostName, ...(options.roots ?? []).map((r) => r.fileName)]),
    errors: inner.diagnostics.flatMap((d) => {
      const mapped = mapDiagnostic(d);
      return mapped === undefined ? [] : [{ raised: d, mapped }];
    }),
    resolve: (from, specifier) =>
      options.resolveImport?.(from, specifier) ??
      resolveSpecifierFile(from, specifier, options.readDocument),
    optionsKey: JSON.stringify(options, (key, value: unknown) =>
      typeof value === 'function' ||
      key === 'unit' ||
      key === 'sourceFile' ||
      key === 'roots' ||
      key === 'fileName' ||
      key === 'emit'
        ? undefined
        : value,
    ),
    ownProgram: (file) =>
      compileTsProgram(file.sourceFile.text, {
        ...options,
        fileName: file.name,
        unit: undefined,
        sourceFile: undefined,
        roots: undefined,
        emit: false,
      }).result.diagnostics,
  });
  diagnostics.push(...located);
  sortFileDiagnosticsByPosition(diagnostics, parsed.hostName);
  remapSpans(linked, [
    ...inner.funcs,
    ...inner.consts,
    ...inner.bindings,
    ...inner.structs.map((s) => s.decl),
    ...inner.overrides,
    ...inner.vars,
  ]);
  const inEntry = (
    start: number,
    length: number,
  ): { start: number; length: number } | undefined => {
    const m = linked.map(start, start + length);
    if (m === undefined || m.file.name !== entryFile.name) return undefined;
    return { start: m.start, length: m.end - m.start };
  };
  const symbols: DeclaredSymbol[] = [];
  for (const sym of inner.symbols) {
    const at = inEntry(sym.start, sym.length);
    if (at === undefined) continue;
    const written = entry.text.slice(at.start, at.start + at.length);
    symbols.push({ ...sym, ...at, name: /^[A-Za-z_]\w*$/.test(written) ? written : sym.name });
  }
  const expressions: LoweredExpression[] = [];
  for (const x of inner.expressions) {
    const at = inEntry(x.start, x.length);
    if (at !== undefined) expressions.push({ ...x, ...at });
  }
  const table = abstractConstTableOf(sourceFile);
  if (table !== undefined) {
    recordAbstractConstTable(entry, {
      decls: table.decls.flatMap((d) => {
        const m = linked.map(d.start, d.start + d.length);
        return m === undefined
          ? []
          : [{ ...d, fileName: m.file.name, start: m.start, length: m.end - m.start }];
      }),
      reads: table.reads.flatMap((r) => {
        const at = inEntry(r.start, r.length);
        return at === undefined ? [] : [{ ...r, ...at }];
      }),
    });
  }
  resetResultCopies(entry);
  mapResultCopies(sourceFile, entry, (offset) => inEntry(offset, 1)?.start);
  const result: CompileTsSourceResult = {
    ...inner,
    diagnostics,
    sourceFile: entry,
    symbols,
    expressions,
  };
  const linkedCompile: LinkedCompile = { linked, sourceFile, symbols: inner.symbols };
  linkedCompiles.set(result, linkedCompile);
  return { result, linked: linkedCompile };
}
