import { resolve } from 'node:path';
import type { Node } from 'typescript/ast';
import { SignatureKind, SymbolFlags, TypeFlags, isUnionType } from 'typescript/sync';
import type { Project, Symbol, Type } from 'typescript/sync';
import { withOpenProject } from '../../src/compiler/ts/program/open-project.js';
import { readEntries } from './entries.js';
import {
  constituents,
  firstDeclarationOf,
  isOptionsName,
  namesUndefined,
} from './option-members.js';
import { optionsFor } from './run.js';

export interface NamedMember {
  readonly type: string;
  readonly file: string;
  readonly path: string;
  readonly widened: boolean;
}

export const OUTPUT_TYPES: readonly string[] = [
  'Pack',
  'PackBinding',
  'PackResource',
  'PackEntry',
  'PackIo',
  'PackGlVertex',
  'PackGlDraw',
  'PackGlCompute',
  'SamplerState',
  'GpuVertexAttr',
  'FieldLayout',
  'Backend',
  'CapSupport',
];

const MAX_DEPTH = 14;

export function namedMembers(root: string): NamedMember[] {
  const options = optionsFor(root, 'dom', 'exactOptionalPropertyTypes');
  const entries = readEntries(root).map((e) => ({ name: e.name, file: resolve(root, e.file) }));
  return withOpenProject(
    { files: [], rootFiles: entries.map((e) => e.file), compilerOptions: options, disk: 'read' },
    (project) => namedMembersOf(project, entries, resolve(root, 'src') + '/'),
  );
}

export function namedMembersOf(
  { program, checker }: Project,
  entries: readonly { readonly name: string; readonly file: string }[],
  sourceRoot: string,
): NamedMember[] {
  const found = new Map<string, NamedMember[]>();
  const visited = new Set<number>();

  const declaredInSource = (symbol: Symbol): boolean =>
    symbol.declarations.some((handle) =>
      handle.resolve()?.getSourceFile().fileName.startsWith(sourceRoot),
    );

  interface Owner {
    readonly type: string;
    readonly file: string;
    readonly rows: NamedMember[];
    readonly prefix: readonly string[];
  }

  function walkProperties(part: Type, at: Node, depth: number, owner?: Owner): void {
    for (const prop of checker.getPropertiesOfType(part)) {
      const propType = checker.getTypeOfSymbolAtLocation(prop, at);
      const path = [...(owner?.prefix ?? []), prop.name];
      if (owner !== undefined && (prop.flags & SymbolFlags.Optional) !== 0) {
        owner.rows.push({
          type: owner.type,
          file: owner.file,
          path: path.join('.'),
          widened: namesUndefined(propType),
        });
      }
      reach(propType, at, depth + 1, owner === undefined ? undefined : { ...owner, prefix: path });
    }
  }

  function reach(type: Type, at: Node, depth: number, owner?: Owner): void {
    if (depth > MAX_DEPTH) return;
    for (const part of constituents(type)) {
      if ((part.flags & TypeFlags.Object) === 0 || visited.has(part.id)) continue;
      visited.add(part.id);
      if (part.isTypeReference() && (checker.isArrayType(part) || checker.isTupleType(part))) {
        for (const arg of checker.getTypeArguments(part)) {
          reach(arg, at, depth + 1, owner);
        }
        continue;
      }
      for (const info of checker.getIndexInfosOfType(part))
        reach(info.valueType, at, depth + 1, owner);
      if (checker.getSignaturesOfType(part, SignatureKind.Call).length > 0) continue;
      const symbol = part.getAliasSymbol() ?? part.getSymbol();
      if (symbol === undefined) continue;
      const anonymous =
        (symbol.flags & SymbolFlags.TypeLiteral) !== 0 || symbol.name.startsWith('__');
      if (anonymous) {
        walkProperties(part, at, depth, owner);
        continue;
      }
      if (!declaredInSource(symbol) || (symbol.flags & SymbolFlags.Class) !== 0) {
        const aliasArguments = part.getAliasTypeArguments();
        const args =
          aliasArguments.length > 0
            ? aliasArguments
            : part.isTypeReference()
              ? checker.getTypeArguments(part)
              : [];
        for (const arg of args) reach(arg, at, depth + 1, owner);
        continue;
      }
      const rows = found.get(symbol.name) ?? [];
      found.set(symbol.name, rows);
      const file = firstDeclarationOf(symbol).getSourceFile().fileName;
      walkProperties(part, at, depth, {
        type: symbol.name,
        file: file.slice(sourceRoot.length - 'src/'.length),
        rows,
        prefix: [],
      });
    }
  }

  const done = new Set<string>();
  for (const entry of entries) {
    const file = program.getSourceFile(entry.file);
    const moduleSymbol = file === undefined ? undefined : checker.getSymbolAtLocation(file);
    if (file === undefined || moduleSymbol === undefined) {
      throw new Error(`export ${entry.name} (${entry.file}) does not resolve to a module`);
    }
    for (const exported of checker.getExportsOfModule(moduleSymbol)) {
      if (!isOptionsName(exported.name) || done.has(exported.name)) continue;
      const symbol =
        exported.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      if ((symbol.flags & (SymbolFlags.Interface | SymbolFlags.TypeAlias)) === 0) continue;
      done.add(exported.name);
      const at = firstDeclarationOf(symbol);
      const declared = checker.getDeclaredTypeOfSymbol(symbol);
      for (const branch of isUnionType(declared) ? declared.getTypes() : [declared]) {
        for (const prop of checker.getPropertiesOfType(branch)) {
          reach(checker.getTypeOfSymbolAtLocation(prop, at), at, 0);
        }
      }
    }
  }
  return [...found.values()].flat().filter((m) => !isOptionsName(m.type));
}
