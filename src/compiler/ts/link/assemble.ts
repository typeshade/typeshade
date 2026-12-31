import type { Identifier, Statement } from 'typescript/ast';
import { followAliases } from './alias-chain.js';
import { emitLinkedText } from './emit-text.js';
import type { LinkedText } from './emit-text.js';
import type { ApartMembers } from './apart/apart-members.js';
import { createFreshNames } from './apart/fresh-names.js';
import { assignNames } from './emitted-names.js';
import { hostNamesUnderEnumMembers, namesUnderEnumMembers } from './under-enum-members.js';
import type { NameBook } from './emitted-names.js';
import { collectEntryExports } from './entry-exports.js';
import type { ExportRef } from './entry-exports.js';
import { carries } from './carried-statements.js';
import { planExports } from './export-plan.js';
import { keepReachable } from './keep-units.js';
import type { LinkProject } from './link-project.js';
import type { LinkSymbols } from './link-symbols.js';
import { placePlain } from './plain-constants.js';
import type { PlainConstant } from './plain-constants.js';
import type { PlainUses } from './plain-uses.js';
import { editsOf, localNamesOf } from './rename-edits.js';
import type { Edit, LinkedFile, ProgramFile, SilencedUse } from './types.js';
import type { Units } from './units.js';
import { silenceUse } from './uses.js';
import type { UseTable } from './uses.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { IsInserted } from '../type-map/library-scope.js';

export interface Analysis {
  readonly link: LinkProject;
  readonly symbols: LinkSymbols;
  readonly units: Units;
  readonly uses: UseTable;
  readonly plain: PlainUses;
  readonly isInserted: IsInserted;
  readonly hiding: ReadonlySet<Identifier>;
  readonly apart: readonly ApartMembers[];
}

export interface Assembly {
  readonly all: readonly LinkedFile[];
  readonly text: LinkedText;
  readonly exports: readonly ExportRef[];
  readonly book: NameBook;
  readonly constants: readonly PlainConstant[];
  readonly holds: (file: ProgramFile, statement: Statement) => boolean;
}

export function linkedFilesOf(
  files: readonly ProgramFile[],
  kept: ReadonlySet<ProgramFile>,
): LinkedFile[] {
  return files.map((f) => ({
    name: f.name,
    sourceFile: f.sf,
    kept: kept.has(f),
  }));
}

export function assembleFrom(
  analysis: Analysis,
  files: readonly ProgramFile[],
  roots: readonly ProgramFile[],
  diagnostics: TsCompilerDiagnostic[],
  silenced: SilencedUse[],
): Assembly {
  const { link, symbols, units, uses, plain, hiding } = analysis;
  const entry = files[0]!;
  const { whole, aliasTarget } = followAliases(entry, roots, link.importedBy);
  const entryExports = collectEntryExports(entry, link.refused, symbols, units);
  const reach = keepReachable(
    units.units,
    units.unitOfStatement,
    whole,
    entryExports,
    uses.globalsOf,
  );
  for (const { file, id, at, refusal } of uses.typeOnlyReads) {
    if (at !== undefined && !reach.kept.has(at)) continue;
    diagnostics.push(refusal);
    silenceUse(silenced, file, id, { nameOnly: true });
  }
  const { book, dropped } = assignNames({
    files,
    entry,
    units: units.units,
    kept: reach,
    written: uses.written,
    underMembers: namesUnderEnumMembers(uses.usesOf),
    hiding,
    diagnostics,
  });
  diagnostics.push(
    ...hostNamesUnderEnumMembers(uses.usesOf, book, (statement) => {
      const unit = units.unitOfStatement.get(statement);
      return unit === undefined || reach.kept.has(unit);
    }),
  );
  for (const [f, fileUses] of uses.usesOf) {
    for (const use of fileUses)
      if (use.unit.names.some((id) => dropped.has(id) && id.text === use.name))
        silenceUse(silenced, f, use.id);
  }
  const plan = planExports(entry, entryExports, units.declarationsBeside, book);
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
  const editInputs = {
    ...carry,
    symbols,
    units,
    book,
    plan,
    uses,
    hiding,
    isInserted: analysis.isInserted,
    plainEdits: placed.edits,
  };
  const localNames = localNamesOf(
    editInputs,
    files,
    createFreshNames(analysis.apart, uses.written),
  );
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
  return {
    all,
    text,
    exports: entryExports,
    book,
    constants: placed.constants,
    holds: (file, statement) => {
      const unit = units.unitOfStatement.get(statement);
      return reach.keptFiles.has(file) && (unit === undefined || reach.kept.has(unit));
    },
  };
}
