import { moduleVarSourceName } from '../../compiler/ts/module-var-names.js';
import type { Node, SourceFile, Statement } from 'typescript/ast';
import {
  isFunctionDeclaration,
  isIdentifier,
  isModuleBlock,
  isSourceFile,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVariableStatement,
} from 'typescript/ast/is';
import type { CompileTsSourceResult } from '../../compiler/ts/source-file.js';
import type { DeclaredSymbol } from '../../compiler/ts/symbols.js';
import { nodeAt } from './node-at.js';
import type { DefinitionPlace, HoverProgram, HoverPrograms } from './types.js';
import { typesOf } from './spell-type.js';

interface OneSymbol {
  readonly symbol: DeclaredSymbol;
  readonly oneOwner: boolean;
}

export function oneOf(at: readonly DeclaredSymbol[], field: boolean): OneSymbol | undefined {
  const ofKind = at.filter((s) => (s.kind === 'field') === field);
  const among = ofKind.length > 0 ? ofKind : at;
  const first = among[0];
  if (first === undefined) return undefined;
  if (!among.every((s) => s.kind === first.kind && typesOf(s) === typesOf(first))) return undefined;
  return { symbol: first, oneOwner: among.every((s) => s.struct === first.struct) };
}

export function declaredSymbolAt(
  analysis: CompileTsSourceResult,
  uri: string,
  defs: readonly DefinitionPlace[],
  field: boolean,
): OneSymbol | undefined {
  for (const def of defs) {
    if (def.fileName !== uri) continue;
    const at = analysis.symbols.filter((s) => s.start === def.start);
    if (at.length > 0) return oneOf(at, field);
  }
  return undefined;
}

export interface ImportedSymbol extends OneSymbol {
  readonly sourceFile: SourceFile;
  readonly start: number;
  readonly moduleVar: boolean;
  readonly program: HoverProgram;
  readonly binding: CompileTsSourceResult['bindings'][number] | undefined;
}

export function readsFromCompiler(kind: DeclaredSymbol['kind'], name: Node): boolean {
  const decl = name.parent;
  if (kind === 'field') return true;
  if (kind === 'function') return isFunctionDeclaration(decl) && isSourceFile(decl.parent);
  if (kind === 'const' || kind === 'binding' || kind === 'override')
    return (
      isVariableDeclaration(decl) &&
      isVariableDeclarationList(decl.parent) &&
      isVariableStatement(decl.parent.parent) &&
      isSourceFile(decl.parent.parent.parent)
    );
  return false;
}

export function unlinkedSymbolAt(
  defs: readonly DefinitionPlace[],
  uri: string,
  programs: HoverPrograms,
  sourceFileOf: (fileName: string) => SourceFile | undefined,
  field: boolean,
): ImportedSymbol | undefined {
  for (const def of defs) {
    if (def.fileName === uri) continue;
    const declaring = programs.of(def.fileName);
    const sourceFile = sourceFileOf(def.fileName);
    if (declaring === undefined || sourceFile === undefined) continue;
    const one = declaredSymbolAt(declaring.analysis, def.fileName, [def], field);
    const name = nodeAt(sourceFile, def.start);
    if (one === undefined || name === undefined || !isIdentifier(name)) continue;
    const { symbol } = one;
    return {
      ...one,
      sourceFile,
      start: def.start,
      moduleVar: declaring.analysis.vars.some((v) => moduleVarSourceName(v) === symbol.name),
      program: declaring,
      binding: undefined,
    };
  }
  return undefined;
}

export function implementationsOf(
  defs: readonly DefinitionPlace[],
  sourceFileOf: (fileName: string) => SourceFile | undefined,
): readonly DefinitionPlace[] {
  return defs.map((def) => {
    const sourceFile = sourceFileOf(def.fileName);
    const name = sourceFile && nodeAt(sourceFile, def.start);
    const decl = name?.parent;
    if (
      name === undefined ||
      !isIdentifier(name) ||
      decl === undefined ||
      !isFunctionDeclaration(decl) ||
      decl.body !== undefined
    )
      return def;
    const container = decl.parent;
    const statements: readonly Statement[] =
      isSourceFile(container) || isModuleBlock(container) ? container.statements : [];
    const body = statements
      .filter(isFunctionDeclaration)
      .find((st) => st.body !== undefined && st.name?.text === name.text);
    if (body?.name === undefined) return def;
    const start = body.name.getStart(sourceFile);
    return { ...def, start, length: body.name.getWidth(sourceFile) };
  });
}
