// Implements: Rule 3.9, Rule 3.2 (docs/language-design.md; traced in reqs/).

import { TS_CODES } from './codes.js';
import { syntaxDiagnostics } from './diagnostic.js';
import { apartMembers } from './link/apart/apart-members.js';
import { createArraySizes } from './link/array-sizes.js';
import { discoverFiles } from './link/discovery.js';
import type { Discovery } from './link/discovery.js';
import { plainBindingsOf } from './link/plain-imports.js';
import { createPlainUses } from './link/plain-uses.js';
import { deadAliasesOf } from './link/import-checks.js';
import { clashesOfFiles } from './link/import-clash.js';
import { refuseLinkedDeclarations } from './link/builtin-declarations.js';
import { withLinkProject } from './link/link-project.js';
import type { LinkProject } from './link/link-project.js';
import { createLinkSymbols } from './link/link-symbols.js';
import type { LinkedProgram, ImportHooks, LinkRoot, SilencedUse } from './link/types.js';
import type { ExportRef } from './link/entry-exports.js';
import { typeOnlyImports } from './link/type-only.js';
import { unitsOfFiles } from './link/units.js';
import { collectUses, silenceUse } from './link/uses.js';
import { assembleFrom, linkedFilesOf } from './link/assemble.js';
import { layoutFilesOf } from './link/layout-files.js';
import type { LayoutFile } from './link/layout-files.js';
import { reservedSlotsOf } from './link/layout-slots.js';
import { hidingDeclarations } from './type-map/hiding-declarations.js';
import type { IsInserted } from './type-map/library-scope.js';
import type { ByParts } from './patterns/by-parts.js';
import { hostNamesOf } from './link/host-clash.js';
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

interface Linked {
  readonly program: Omit<LinkedProgram, 'reserved' | 'made'>;
  readonly layouts: readonly LayoutFile[];
}

const firstOfEachName = (exports: readonly ExportRef[]): readonly ExportRef[] =>
  exports.filter((e) => exports.find((x) => x.name === e.name) === e);

function linkFiles(
  link: LinkProject,
  discovery: Discovery,
  isInserted: IsInserted,
  byParts: ByParts,
): Linked {
  const { files } = link;
  const diagnostics = [...discovery.diagnostics];
  const syntax = files.flatMap((f) =>
    syntaxDiagnostics(f.sf, f.syntaxErrors).map((d) => ({ ...d, fileName: f.name })),
  );
  diagnostics.push(...syntax);
  const entry = files[0]!;
  const linkedFileName = `${entry.name}.linked.ts`;
  if (syntax.length > 0) {
    const program = {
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
      hostNames: hostNamesOf(files),
      readFiles: [...files.map((f) => f.name), ...discovery.plain.map((p) => p.target)],
      refusedNames: new Set<string>(),
      clashes: [],
      byParts,
    };
    return { program, layouts: [] };
  }

  const symbols = createLinkSymbols(link);
  const refusedNames = refuseLinkedDeclarations(files, symbols, diagnostics);
  const units = unitsOfFiles(files, symbols);
  const silenced: SilencedUse[] = [];
  const dead = deadAliasesOf(link, symbols, diagnostics);
  const bindings = plainBindingsOf(link, discovery.library, symbols, diagnostics);
  const plain = createPlainUses(
    bindings,
    diagnostics,
    (f, id) => silenceUse(silenced, f, id),
    byParts,
  );
  const importsTypeOnly = typeOnlyImports(symbols);
  const uses = collectUses({
    plain,
    files,
    symbols,
    units,
    sizes: createArraySizes(symbols, units, importsTypeOnly),
    importsTypeOnly,
    dead,
    diagnostics,
    silenced,
  });
  const apart = files.map((f) => apartMembers(f.sf, symbols.declarationRead));
  const hiding = new Set([
    ...files.flatMap((f) => hidingDeclarations(f.sf)),
    ...apart.flatMap((a) => a.members.map((m) => m.name)),
  ]);
  const analysis = { link, symbols, units, uses, plain, isInserted, hiding, apart };
  const roots = files.filter((f) => f.root);
  const built = assembleFrom(analysis, files, roots, diagnostics, silenced);
  diagnostics.sort((a, b) => +(b.code === TS_CODES.IMPORT) - +(a.code === TS_CODES.IMPORT));
  const program = {
    fatal: false,
    diagnostics,
    fileName: linkedFileName,
    source: built.text.source,
    files: built.all,
    exports: firstOfEachName(built.exports).map((e) => ({
      name: e.name,
      emitted: built.book.emittedName(e.unit, e.declared),
      file: e.unit.file.name,
    })),
    map: built.text.map,
    objects: built.text.objects,
    placed: new Map(built.constants.map((c) => [c.name, c])),
    silenced,
    hostNames: hostNamesOf(files),
    refusedNames,
    clashes: clashesOfFiles(link, symbols, built.holds),
    byParts: new Set([...byParts, ...plain.byParts, ...uses.byParts]),
    readFiles: [...new Set([...files.map((f) => f.name), ...discovery.library.names()])],
  };
  return { program, layouts: layoutFilesOf(analysis, built) };
}

export function linkProgram(
  roots: readonly LinkRoot[],
  hooks: ImportHooks,
  isInserted: IsInserted = () => false,
  byParts: ByParts = new Set(),
): LinkedProgram {
  const discovery = discoverFiles(roots, hooks);
  const { program, layouts } = withLinkProject(discovery, (link) =>
    linkFiles(link, discovery, isInserted, byParts),
  );
  const made = { names: new Map(), covers: () => false, textOf: () => undefined };
  return { ...program, reserved: reservedSlotsOf(layouts), made };
}
