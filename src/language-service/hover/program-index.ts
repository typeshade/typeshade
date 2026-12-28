import type { Node, SourceFile } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isImportDeclaration,
  isModuleDeclaration,
  isNamedImports,
} from 'typescript/ast/is';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import type { Checker } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { linkedCompileOf, type CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { DeclaredSymbol } from '../../compiler/ts/symbols.js';
import { patternText } from '../../compiler/ts/lower/function-signature/pattern-parameter.js';
import { marked } from '../projection/shown-types.js';
import { isHiddenIn } from './library-type.js';
import { nodeAt } from './node-at.js';
import type { HoverProgram, StructNames } from './types.js';
import { spellShaderType, withDeclaredName } from './spell-type.js';

export const placeKey = (fileName: string, start: number): string =>
  `${fileName}\0${String(start)}`;

function namespacesAround(node: Node): string[] {
  const out: string[] = [];
  for (let n: Node | undefined = node.parent; n !== undefined; n = n.parent)
    if (isModuleDeclaration(n) && isIdentifier(n.name)) out.unshift(n.name.text);
  return out;
}

interface StructDecl {
  readonly place: string;
  readonly emitted: string;
  readonly written: string;
}

interface ProgramIndex {
  readonly structs: ReadonlyMap<string, StructDecl>;
  readonly params: ReadonlySet<string>;
  readonly declared: ReadonlyMap<
    string,
    { readonly symbols: DeclaredSymbol[]; readonly sourceFile: SourceFile }
  >;
}

export function programIndexOf(program: HoverProgram): ProgramIndex {
  const known = programIndexes.get(program.analysis);
  if (known !== undefined) return known;
  const structs = new Map<string, StructDecl>();
  const params = new Set<string>();
  const declared = new Map<string, { symbols: DeclaredSymbol[]; sourceFile: SourceFile }>();
  const declaredName = (sourceFile: SourceFile, start: number): string | undefined => {
    const id = nodeAt(sourceFile, start);
    return id === undefined || !isIdentifier(id)
      ? undefined
      : [...namespacesAround(id), id.text].join('_');
  };
  const add = (
    symbol: DeclaredSymbol,
    place: string,
    emitted: string | undefined,
    written: string | undefined,
  ): void => {
    if (symbol.kind === 'param') params.add(place);
    if (symbol.kind === 'struct' && emitted !== undefined && written !== undefined)
      structs.set(symbol.name, { place, emitted, written });
  };
  const linked = linkedCompileOf(program.analysis);
  if (linked !== undefined) {
    for (const symbol of linked.symbols) {
      const end = symbol.start + symbol.length;
      const at = linked.linked.map(symbol.start, end);
      if (at === undefined) continue;
      const place = placeKey(at.file.name, at.start);
      const here = declared.get(place);
      if (here === undefined)
        declared.set(place, { symbols: [symbol], sourceFile: at.file.sourceFile });
      else here.symbols.push(symbol);
      if (symbol.kind === 'struct')
        add(
          symbol,
          place,
          declaredName(linked.sourceFile, symbol.start),
          declaredName(at.file.sourceFile, at.start),
        );
      else add(symbol, place, undefined, undefined);
    }
  } else {
    const sourceFile = program.tree;
    for (const symbol of program.analysis.symbols) {
      if (symbol.kind !== 'param' && symbol.kind !== 'struct') continue;
      const written = symbol.kind === 'struct' ? declaredName(sourceFile, symbol.start) : undefined;
      add(symbol, placeKey(program.uri, symbol.start), written, written);
    }
  }
  const index = { structs, params, declared };
  programIndexes.set(program.analysis, index);
  return index;
}
const programIndexes = new WeakMap<CompileTsSourceResult, ProgramIndex>();

function importNamesOf(
  view: ProgramView,
  sourceFile: SourceFile,
): ReadonlyMap<string, string | undefined> {
  const { checker } = view;
  let ofChecker = importNames.get(checker);
  if (ofChecker === undefined) {
    ofChecker = new WeakMap();
    importNames.set(checker, ofChecker);
  }
  const known = ofChecker.get(sourceFile);
  if (known !== undefined) return known;
  const out = new Map<string, string | undefined>();
  ofChecker.set(sourceFile, out);
  for (const stmt of sourceFile.statements) {
    if (!isImportDeclaration(stmt)) continue;
    const bindings = stmt.importClause?.namedBindings;
    if (bindings === undefined || !isNamedImports(bindings)) continue;
    for (const spec of bindings.elements) {
      const alias = checker.getSymbolAtLocation(spec.name);
      if (alias === undefined) continue;
      for (const handle of checker.getAliasedSymbol(alias).declarations) {
        const decl = handle.resolve(view.project);
        const name = decl && getNameOfDeclaration(decl);
        if (decl === undefined || name === undefined) continue;
        const place = placeKey(view.paths.uriOf(decl.getSourceFile().fileName), name.getStart());
        out.set(
          place,
          out.has(place) && out.get(place) !== spec.name.text ? undefined : spec.name.text,
        );
      }
    }
  }
  return out;
}
const importNames = new WeakMap<Checker, WeakMap<SourceFile, Map<string, string | undefined>>>();

export function structNamesOf(
  program: HoverProgram,
  sourceFile: SourceFile,
  view: ProgramView,
): StructNames {
  const written = (name: string): string => {
    const decl = programIndexOf(program).structs.get(name);
    if (decl === undefined) return name;
    const imported = importNamesOf(view, sourceFile).get(decl.place);
    return withDeclaredName(name, decl.emitted, imported ?? decl.written);
  };
  const library = (name: string): string => (isHiddenIn(sourceFile, name) ? marked(name) : name);
  return Object.assign(written, { library });
}

export function writtenParams(
  sourceFile: SourceFile,
  start: number,
  program: HoverProgram,
  fn: DeclaredSymbol,
  struct: StructNames,
): string[] {
  const types = (fn.params ?? []).map((p) => spellShaderType(p.type, struct));
  let node: Node | undefined = nodeAt(sourceFile, start);
  while (node !== undefined && !isFunctionDeclaration(node)) node = node.parent;
  const { params } = programIndexOf(program);
  const kept = (node?.parameters ?? []).filter(
    (p) =>
      !isIdentifier(p.name) ||
      params.has(placeKey(sourceFile.fileName, p.name.getStart(sourceFile))),
  );
  if (kept.length !== types.length)
    return (fn.params ?? []).map((p, i) => `${p.name}: ${types[i]!}`);
  return kept.map((p, i) => {
    return `${patternText(p.name, sourceFile)}: ${types[i]!}`;
  });
}
