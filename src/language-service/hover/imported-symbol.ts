import { moduleVarSourceName } from '../../compiler/ts/module-var-names.js';
import type { SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import { linkedCompileOf } from '../../compiler/ts/source-file.js';
import type { ProgramView } from '../session/program-view.js';
import { nodeAt } from './node-at.js';
import { placeKey, programIndexOf, structNamesOf } from './program-index.js';
import { typesOf } from './spell-type.js';
import {
  oneOf,
  readsFromCompiler,
  unlinkedSymbolAt,
  type ImportedSymbol,
} from './symbol-lookup.js';
import type { DefinitionPlace, HoverProgram, HoverPrograms } from './types.js';

function importedSymbolAt(
  program: HoverProgram,
  defs: readonly DefinitionPlace[],
  declaredIn: (fileName: string) => boolean,
  field: boolean,
): ImportedSymbol | undefined {
  const { analysis } = program;
  if (linkedCompileOf(analysis) === undefined) return undefined;
  const { declared } = programIndexOf(program);
  for (const def of defs) {
    if (!declaredIn(def.fileName)) continue;
    const here = declared.get(placeKey(def.fileName, def.start));
    if (here === undefined) continue;
    const { sourceFile } = here;
    const one = oneOf(here.symbols, field);
    const name = nodeAt(sourceFile, def.start);
    if (one === undefined || name === undefined || !isIdentifier(name)) return undefined;
    const { symbol } = one;
    if (!readsFromCompiler(symbol.kind, name)) return undefined;
    return {
      ...one,
      sourceFile,
      start: def.start,
      moduleVar: analysis.vars.some((v) => moduleVarSourceName(v) === symbol.name),
      program,
      binding:
        symbol.kind === 'binding'
          ? analysis.bindings.find((b) => b.name === symbol.name)
          : undefined,
    };
  }
  return undefined;
}

export interface ImportedSymbolSearch {
  readonly view: ProgramView;
  readonly uri: string;
  readonly sourceFile: SourceFile;
  readonly self: HoverProgram;
  readonly defs: readonly DefinitionPlace[];
  readonly property: boolean;
  readonly programs: HoverPrograms;
}

export function importedSymbolOf(search: ImportedSymbolSearch): ImportedSymbol | undefined {
  const { view, uri, sourceFile, self, defs, property, programs } = search;
  const inProgram = importedSymbolAt(self, defs, (fileName) => fileName !== uri, property);
  if (inProgram !== undefined) return inProgram;
  if (property && defs.some((d) => d.fileName === uri)) {
    const found = programs
      .linking(uri)
      .map((p) => importedSymbolAt(p, defs, (fileName) => fileName === uri, property))
      .filter((f) => f !== undefined);
    const first = found[0];
    if (first === undefined) return undefined;
    if (!found.every((f) => typesOf(f.symbol) === typesOf(first.symbol))) return undefined;
    const ownerIn = (f: ImportedSymbol): string =>
      structNamesOf(f.program, sourceFile, view)(f.symbol.struct ?? '');
    return {
      ...first,
      oneOwner: found.every((f) => f.oneOwner && ownerIn(f) === ownerIn(first)),
    };
  }
  const files = new Set(linkedCompileOf(self.analysis)?.linked.files.map((f) => f.name));
  const local = defs.filter((d) => d.fileName !== uri && files.has(d.fileName));
  if (local.length > 0) {
    const { declared } = programIndexOf(self);
    if (local.some((d) => declared.has(placeKey(d.fileName, d.start)))) return undefined;
  }
  return unlinkedSymbolAt(defs, uri, programs, (fileName) => view.sourceFile(fileName), property);
}
