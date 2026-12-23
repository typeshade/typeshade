// Implements: Rule 3.9, Rule 3.2 (docs/language-design.md; traced in reqs/).

import { TS_CODES } from './codes.js';
import { syntaxDiagnostics } from './diagnostic.js';
import { followAliases } from './link/alias-chain.js';
import { createArraySizes } from './link/array-sizes.js';
import { assignNames } from './link/emitted-names.js';
import { emitLinkedText } from './link/emit-text.js';
import { carries } from './link/carried-statements.js';
import { discoverFiles } from './link/discovery.js';
import type { Discovery } from './link/discovery.js';
import { placePlain } from './link/plain-constants.js';
import { plainBindingsOf } from './link/plain-imports.js';
import { createPlainUses } from './link/plain-uses.js';
import { collectEntryExports } from './link/entry-exports.js';
import { planExports } from './link/export-plan.js';
import { deadAliasesOf } from './link/import-checks.js';
import { keepReachable } from './link/keep-units.js';
import { withLinkProject } from './link/link-project.js';
import type { LinkProject } from './link/link-project.js';
import { createLinkSymbols } from './link/link-symbols.js';
import { editsOf, localNamesOf } from './link/rename-edits.js';
import type {
  LinkedFile,
  LinkedProgram,
  ImportHooks,
  LinkRoot,
  SilencedUse,
} from './link/types.js';
import type { Edit, ProgramFile } from './link/types.js';
import { unitsOfFiles } from './link/units.js';
import { collectUses, silenceUse } from './link/uses.js';
export { hasModuleReference } from './link/module-syntax.js';
export type {
  ImportHooks,
  LinkedFile,
  LinkedExport,
  MappedSpan,
  LinkedProgram,
  SilencedUse,
  LinkRoot,
} from './link/types.js';

function linkedFilesOf(
  files: readonly ProgramFile[],
  kept: ReadonlySet<ProgramFile>,
): LinkedFile[] {
  return files.map((f) => ({ name: f.name, sourceFile: f.sf, kept: kept.has(f) }));
}

function linkFiles(link: LinkProject, discovery: Discovery): LinkedProgram {
  const { files } = link;
  const diagnostics = [...discovery.diagnostics];
  const syntax = files.flatMap((f) =>
    syntaxDiagnostics(f.sf, f.syntaxErrors).map((d) => ({ ...d, fileName: f.name })),
  );
  diagnostics.push(...syntax);
  const entry = files[0]!;
  const linkedFileName = `${entry.name}.linked.ts`;
  if (syntax.length > 0) {
    return {
      fatal: true,
      diagnostics,
      fileName: linkedFileName,
      source: '',
      files: linkedFilesOf(files, new Set()),
      exports: [],
      map: () => undefined,
      objects: [],
      placed: new Map(),
      silenced: [],
      readFiles: [...files.map((f) => f.name), ...discovery.plain.map((p) => p.target)],
    };
  }

  const symbols = createLinkSymbols(link);
  const units = unitsOfFiles(files, symbols);
  const silenced: SilencedUse[] = [];
  const { whole, aliasTarget } = followAliases(
    entry,
    files.filter((f) => f.root),
    link.importedBy,
  );
  const dead = deadAliasesOf(link, symbols, diagnostics);
  const bindings = plainBindingsOf(link, discovery.library, symbols, diagnostics);
  const plain = createPlainUses(bindings, diagnostics, (f, id) => silenceUse(silenced, f, id));
  const uses = collectUses({
    plain,
    files,
    symbols,
    units,
    sizes: createArraySizes(symbols, units),
    dead,
    diagnostics,
    silenced,
  });
  const entryExports = collectEntryExports(entry, link.refused, symbols, units);
  const reach = keepReachable(
    units.units,
    units.unitOfStatement,
    whole,
    entryExports,
    uses.globalsOf,
  );
  const { book, dropped } = assignNames({
    files,
    entry,
    units: units.units,
    kept: reach,
    written: uses.written,
    diagnostics,
  });
  for (const [f, fileUses] of uses.usesOf) {
    for (const use of fileUses) if (dropped.has(use.unit)) silenceUse(silenced, f, use.id);
  }
  const plan = planExports(entry, entryExports, units.overloadsOf, book);
  const carry = {
    entry,
    aliasTarget,
    unitOfStatement: units.unitOfStatement,
    kept: reach.kept,
    dropped,
  };
  const placed = placePlain(plain, book, uses.written, reach.globals, (f, stmt) =>
    carries(carry, f, stmt),
  );
  const editsByFile = new Map<ProgramFile, Edit[]>();
  const editInputs = { ...carry, symbols, units, book, plan, uses, plainEdits: placed.edits };
  const localNames = localNamesOf(editInputs, files);
  for (const f of reach.keptFiles) editsByFile.set(f, editsOf(editInputs, localNames, f));
  const all = linkedFilesOf(files, reach.keptFiles);
  const text = emitLinkedText({
    ...carry,
    files,
    keptFiles: reach.keptFiles,
    plan,
    editsByFile,
    constants: placed.constants,
    linkedOf: new Map(files.map((f, i) => [f, all[i]!])),
  });
  diagnostics.sort((a, b) => +(b.code === TS_CODES.IMPORT) - +(a.code === TS_CODES.IMPORT));
  return {
    fatal: false,
    diagnostics,
    fileName: linkedFileName,
    source: text.source,
    files: all,
    exports: entryExports.map((e) => ({
      name: e.name,
      emitted: book.emittedName(e.unit, e.declared),
      file: e.unit.file.name,
    })),
    map: text.map,
    objects: text.objects,
    placed: new Map(placed.constants.map((c) => [c.name, c])),
    silenced,
    readFiles: [...new Set([...files.map((f) => f.name), ...discovery.library.names()])],
  };
}

export function linkProgram(roots: readonly LinkRoot[], hooks: ImportHooks): LinkedProgram {
  const discovery = discoverFiles(roots, hooks);
  return withLinkProject(discovery, (link) => linkFiles(link, discovery));
}
