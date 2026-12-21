import { resolve } from 'node:path';
import type { Node } from 'typescript/ast';
import { SignatureKind, SymbolFlags, TypeFlags } from 'typescript/sync';
import type { Checker, Program, Type } from 'typescript/sync';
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
    (type.isUnion() && type.types.some((t) => (t.flags & TypeFlags.Undefined) !== 0))
  );
}

export function constituents(type: Type): Type[] {
  const parts = type.isUnion() ? type.types : [type];
  return parts.flatMap((part) => (part.isIntersection() ? part.types : [part]));
}

function membersOf(
  checker: Checker,
  type: Type,
  at: Node,
  path: readonly string[],
  seen: Set<Type>,
  into: { path: readonly string[]; widened: boolean }[],
): void {
  if (seen.has(type) || path.length > 4) return;
  seen.add(type);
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
  const program = ts.createProgram({ rootNames: entries.map((e) => e.file), options });
  return optionMembersOf(program, entries);
}

export function optionMembersOf(
  program: Program,
  entries: readonly { readonly name: string; readonly file: string }[],
): OptionMember[] {
  const checker = program.getTypeChecker();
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
      const key = `${symbol.name}@${symbol.declarations?.[0]?.getSourceFile().fileName}`;
      if (done.has(key)) continue;
      done.add(key);
      const type = checker.getDeclaredTypeOfSymbol(symbol);
      const into: { path: readonly string[]; widened: boolean }[] = [];
      for (const branch of type.isUnion() ? type.types : [type]) {
        membersOf(checker, branch, symbol.declarations![0]!, [], new Set(), into);
      }
      for (const m of into) found.push({ entry: entry.name, type: exported.name, ...m });
    }
  }
  return found;
}
