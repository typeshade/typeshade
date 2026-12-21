import { resolve } from 'node:path';
import type { Node } from 'typescript/ast';
import {
  SignatureKind,
  SymbolFlags,
  TypeFlags,
  isIntersectionType,
  isUnionType,
} from 'typescript/sync';
import type { Checker, Project, Symbol, Type } from 'typescript/sync';
import { withOpenProject } from '../../src/compiler/ts/program/open-project.js';
import { readEntries } from './entries.js';
import { optionsFor } from './run.js';

export interface OptionMember {
  readonly entry: string;
  readonly type: string;
  readonly path: readonly string[];
  readonly widened: boolean;
}

export const isOptionsName = (name: string): boolean =>
  /Options$/.test(name) || name === 'EmitIdentityInput';

export function namesUndefined(type: Type): boolean {
  return (
    (type.flags & TypeFlags.Undefined) !== 0 ||
    (isUnionType(type) && type.getTypes().some((t) => (t.flags & TypeFlags.Undefined) !== 0))
  );
}

export function constituents(type: Type): Type[] {
  const parts = isUnionType(type) ? type.getTypes() : [type];
  return parts.flatMap((part) => (isIntersectionType(part) ? part.getTypes() : [part]));
}

export function firstDeclarationOf(symbol: Symbol): Node {
  const declaration = symbol.declarations[0]?.resolve();
  if (declaration === undefined) throw new Error(`${symbol.name} has no declaration`);
  return declaration;
}

function membersOf(
  checker: Checker,
  type: Type,
  at: Node,
  path: readonly string[],
  seen: Set<number>,
  into: { path: readonly string[]; widened: boolean }[],
): void {
  if (seen.has(type.id) || path.length > 4) return;
  seen.add(type.id);
  for (const prop of checker.getPropertiesOfType(type)) {
    const propType = checker.getTypeOfSymbolAtLocation(prop, at);
    const here = [...path, prop.name];
    if ((prop.flags & SymbolFlags.Optional) !== 0) {
      into.push({ path: here, widened: namesUndefined(propType) });
    }
    for (const part of constituents(propType)) {
      const symbol = part.getSymbol();
      const anonymous = symbol !== undefined && (symbol.flags & SymbolFlags.TypeLiteral) !== 0;
      if (anonymous && checker.getSignaturesOfType(part, SignatureKind.Call).length === 0) {
        membersOf(checker, part, at, here, seen, into);
      }
    }
  }
}

export function optionMembers(root: string): OptionMember[] {
  const options = optionsFor(root, 'dom', 'exactOptionalPropertyTypes');
  const entries = readEntries(root).map((e) => ({ name: e.name, file: resolve(root, e.file) }));
  return withOpenProject(
    { files: [], rootFiles: entries.map((e) => e.file), compilerOptions: options, disk: 'read' },
    (project) => optionMembersOf(project, entries),
  );
}

export function optionMembersOf(
  { program, checker }: Project,
  entries: readonly { readonly name: string; readonly file: string }[],
): OptionMember[] {
  const found: OptionMember[] = [];
  const done = new Set<string>();
  for (const entry of entries) {
    const file = program.getSourceFile(entry.file);
    const moduleSymbol = file === undefined ? undefined : checker.getSymbolAtLocation(file);
    if (file === undefined || moduleSymbol === undefined) {
      throw new Error(`export ${entry.name} (${entry.file}) does not resolve to a module`);
    }
    for (const exported of checker.getExportsOfModule(moduleSymbol)) {
      if (!isOptionsName(exported.name)) continue;
      const symbol =
        exported.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      if ((symbol.flags & (SymbolFlags.Interface | SymbolFlags.TypeAlias)) === 0) continue;
      const key = `${symbol.name}@${symbol.declarations[0]?.path}`;
      if (done.has(key)) continue;
      done.add(key);
      const type = checker.getDeclaredTypeOfSymbol(symbol);
      const at = firstDeclarationOf(symbol);
      const into: { path: readonly string[]; widened: boolean }[] = [];
      for (const branch of isUnionType(type) ? type.getTypes() : [type]) {
        membersOf(checker, branch, at, [], new Set(), into);
      }
      for (const m of into) found.push({ entry: entry.name, type: exported.name, ...m });
    }
  }
  return found;
}
