import { cycleMembers } from '../../../core/passes/recursion.js';
import { projectedReaderOf } from '../abstract-const/projected-readers.js';
import { withSourceUnit } from '../program/compile-unit.js';
import type { ParsedSource, SourceUnit } from '../program/compile-unit.js';
import { reportMisplacedDirective } from './misplaced-directive.js';
import { directiveStatementOf } from '../directive-statement.js';
import { carryRefusals } from '../semantic.js';
import type { DeclaredSymbol } from '../symbols.js';
import {
  abstractConstTableOf,
  recordAbstractConstTable,
  mapInferredReturns,
  mapLoweredExpressions,
  mapResultCopies,
  resetResultCopies,
} from '../symbols.js';
import { sortFileDiagnosticsByPosition } from '../diagnostic.js';
import { linkProgram } from '../link.js';
import { patternsToRead, type ByParts } from '../patterns/by-parts.js';
import { linkedPlaces, withPatternsExpanded } from '../patterns/expand-linked.js';
import { sayClashes } from '../duplicate-names/refuse.js';
import { carryDroppedHosts } from '../../../core/host-externs.js';
import { isSilenced } from '../link/silenced.js';
import type { ImportHooks, LinkedProgram } from '../link/types.js';
import type { LinkedCompile, ProgramCompile, ProgramOptions } from './program-types.js';
import { resolveSpecifierFile } from '../specifier.js';
import { locateProgramErrors } from '../program-refusals.js';
import { withLinkedOrigin, type LinkedOrigin } from '../written-context.js';
import { UNKNOWN_NAME_CODES } from './unknown-name-codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { withoutMadeNames } from './made-name-errors.js';
import { remapSpans } from './remap-spans.js';
import { placesOfBranches } from '../sequence/written-branch.js';
import { allInlinedScopes, allScopedNames } from '../../../core/ir/scoped-names.js';
import { insertedBy } from '../type-map/library-scope.js';
import { linkedProjectionOf } from './linked-projections.js';
import { withoutHiddenCastsOfFile } from './linked-hidden-casts.js';
import { placedObjectDiagnostic, repeatsPlacedObject } from './placed-object.js';

export function compileLinked(
  parsed: ParsedSource,
  options: ProgramOptions,
  diagnostics: TsCompilerDiagnostic[],
  compileText: (source: string, options: ProgramOptions) => ProgramCompile,
): ProgramCompile {
  const entry = parsed.sourceFile;
  const hooks: ImportHooks = {
    ...(options.readDocument ? { readDocument: options.readDocument } : {}),
    ...(options.resolveImport ? { resolveImport: options.resolveImport } : {}),
  };
  const program = linkProgram(
    [{ fileName: parsed.hostName, text: entry.text }, ...(options.roots ?? [])],
    hooks,
    insertedBy(
      parsed.hostName,
      { starts: options.projection?.starts ?? [], lengths: options.projection?.lengths ?? [] },
      projectedReaderOf(options.readDocument),
    ),
    options.byParts,
  );
  const reported = diagnostics.length;
  diagnostics.push(...program.diagnostics);
  const empty: ProgramCompile['result'] = {
    hasDirective: true,
    funcs: [],
    diagnostics,
    consts: [],
    bindings: [],
    structs: [],
    overrides: [],
    vars: [],
    enables: [],
    symbols: [],
    expressions: [],
  };
  if (program.fatal) return { result: empty };
  for (const f of program.files) {
    if (!f.kept) continue;
    const late = directiveStatementOf(f.sourceFile);
    if (late !== undefined) {
      reportMisplacedDirective(f.sourceFile, late, diagnostics, f.name);
    }
  }

  const linked = withPatternsExpanded(program);
  const compiled = withSourceUnit(linked.fileName, linked.source, (unit) =>
    compileLinkedText(unit, parsed, linked, options, diagnostics, compileText),
  );
  if (!('unread' in compiled)) return compiled;
  const byParts = new Set([...linked.byParts, ...compiled.unread]);
  diagnostics.length = reported;
  return compileLinked(parsed, { ...options, byParts }, diagnostics, compileText);
}

function compileLinkedText(
  unit: SourceUnit,
  parsed: ParsedSource,
  linked: LinkedProgram,
  options: ProgramOptions,
  diagnostics: TsCompilerDiagnostic[],
  compileText: (source: string, options: ProgramOptions) => ProgramCompile,
): ProgramCompile | { readonly unread: ByParts } {
  const entry = parsed.sourceFile;
  const sourceFile = unit.sourceFile;
  const projected = projectedReaderOf(options.readDocument);
  const projection = linkedProjectionOf(sourceFile, entry, linked, projected);
  const silenced = new Set(linked.silenced.map((u) => `${u.start} ${u.end} ${u.file}`));
  const origin: LinkedOrigin = {
    sourceFile,
    files: linked.files.map((f) => f.name),
    line: (start) => {
      const m = linked.map(start, start + 1);
      return m?.file.sourceFile.getLineAndCharacterOfPosition(m.start).line;
    },
    placed: (name) => linked.placed.get(name)?.read,
    positions: (name) => linked.made.names.get(name)?.positions,
    unbound: (start, end) => {
      const m = linked.map(start, end);
      return m !== undefined && silenced.has(`${m.start} ${m.end} ${m.file.name}`);
    },
    written: (start, end) => {
      const m = linked.map(start, end);
      const text = linked.made.textOf(start, end);
      return m && { file: m.file.name, text: text ?? m.file.sourceFile.text.slice(m.start, m.end) };
    },
  };
  const inner = withLinkedOrigin(
    origin,
    () =>
      compileText(linked.source, {
        ...options,
        unit,
        projection,
        numbering: { first: 0, reserved: linked.reserved },
        refusedNames: linked.refusedNames,
        emit: linked.refusedNames.size === 0 && (options.emit ?? true),
        exportedConstants: undefined,
        readDocument: undefined,
        resolveImport: undefined,
        roots: undefined,
        byParts: undefined,
      }).result,
  );

  const unread = patternsToRead(sourceFile, inner.diagnostics, linkedPlaces(linked));
  if (unread.size > 0) return { unread };

  const entryFile = linked.files[0]!;
  carryRefusals(sourceFile, entry, (start, end) => {
    const m = linked.map(start, end);
    return m !== undefined && m.file.name === entryFile.name ? m : undefined;
  });
  const mapDiagnostic = (d: TsCompilerDiagnostic): TsCompilerDiagnostic | undefined => {
    if (d.fileName !== linked.fileName) return d;
    const object = linked.objects.find((o) => d.start >= o.from && d.start < o.to);
    if (object !== undefined) return placedObjectDiagnostic(d, object);
    const m = linked.map(d.start, d.start + d.length);
    const file = m?.file.sourceFile ?? entryFile.sourceFile;
    const start = m?.start ?? entry.statements[0]?.getStart(entry) ?? 0;
    const end = m?.end ?? entry.statements[0]?.getEnd() ?? start;
    if (
      m !== undefined &&
      d.code !== undefined &&
      UNKNOWN_NAME_CODES.has(d.code) &&
      isSilenced(linked.silenced, m, d.message)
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
    entryName: parsed.hostName,
    linked,
    linkedSource: sourceFile,
    roots: new Set([parsed.hostName, ...(options.roots ?? []).map((r) => r.fileName)]),
    errors: withoutMadeNames(
      inner.diagnostics.flatMap((d, i) => {
        const mapped = mapDiagnostic(d);
        return mapped === undefined || repeatsPlacedObject(d, linked, inner.diagnostics, i)
          ? []
          : [{ raised: d, mapped }];
      }),
      linked.made,
    ),
    resolve: (from, specifier) =>
      options.resolveImport?.(from, specifier) ??
      resolveSpecifierFile(from, specifier, options.readDocument),
    optionsKey: JSON.stringify(options, (key, value: unknown) =>
      typeof value === 'function' ||
      key === 'unit' ||
      key === 'projection' ||
      key === 'roots' ||
      key === 'fileName' ||
      key === 'emit'
        ? undefined
        : value,
    ),
    projected,
    ownProgram: (file) =>
      compileText(file.sourceFile.text, {
        ...options,
        fileName: file.name,
        unit: undefined,
        projection: projected?.(file.name),
        exportedConstants: undefined,
        roots: undefined,
        byParts: undefined,
        emit: false,
      }).result.diagnostics,
  });
  diagnostics.push(...located.map((d) => withoutHiddenCastsOfFile(d, linked)));
  sayClashes(linked.clashes, diagnostics);
  sortFileDiagnosticsByPosition(diagnostics, parsed.hostName);
  remapSpans(linked, [
    ...inner.funcs,
    ...placesOfBranches(inner.funcs),
    ...cycleMembers(inner.funcs),
    ...allScopedNames(inner.funcs),
    ...allInlinedScopes(inner.funcs),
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
    const m = linked.made.covers(start, start + length)
      ? undefined
      : linked.map(start, start + length);
    if (m === undefined || m.file.name !== entryFile.name) return undefined;
    return { start: m.start, length: m.end - m.start };
  };
  const symbols: DeclaredSymbol[] = [];
  for (const sym of inner.symbols) {
    const at = inEntry(sym.start, sym.length);
    if (at === undefined) continue;
    const written = entry.text.slice(at.start, at.start + at.length);
    const isWhole = sourceFile.text.slice(sym.start, sym.start + sym.length) === sym.name;
    symbols.push({
      ...sym,
      ...at,
      name: isWhole && /^[A-Za-z_]\w*$/.test(written) ? written : sym.name,
    });
  }
  const expressions = mapLoweredExpressions(sourceFile, entry, inner.expressions, inEntry);
  const table = abstractConstTableOf(sourceFile);
  if (table !== undefined) {
    recordAbstractConstTable(entry, {
      decls: table.decls.flatMap((d) => {
        const m = linked.map(d.start, d.start + d.length);
        return m === undefined || linked.made.covers(d.start, d.start + d.length)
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
  const startInEntry = (offset: number): number | undefined => inEntry(offset, 1)?.start;
  mapResultCopies(sourceFile, entry, startInEntry);
  mapInferredReturns(sourceFile, entry, startInEntry);
  const externs = carryDroppedHosts(inner.externs, linked.hostNames);
  const result: ProgramCompile['result'] = {
    ...inner,
    ...(externs === undefined ? {} : { externs }),
    diagnostics,
    symbols,
    expressions,
  };
  const written = inner.symbols.filter((s) => !linked.made.covers(s.start, s.start + s.length));
  const linkedCompile: LinkedCompile = { linked, sourceFile, symbols: written };
  return { result, linked: linkedCompile };
}
