import type { AccessorDeclaration, Identifier } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { typeEq, type ShaderType } from '../../../core/ir/types.js';
import { isStaticMember } from '../class-names/member-modifiers.js';
import { pushTypeArguments } from '../generics.js';
import type { ClassMethod, CollectedStruct, ContractMethod } from '../struct-model.js';
import { typeOf } from './contract-signature.js';
import { memberNameOf, ownParameters } from './field-function.js';

function accessorEntry(a: AccessorDeclaration): ContractMethod | undefined {
  if (isStaticMember(a) || !isIdentifier(a.name)) return undefined;
  const sourceFile = a.getSourceFile();
  if (isGetAccessorDeclaration(a)) {
    const ret = typeOf(a.type, sourceFile);
    return { name: a.name.text, arity: 0, kind: 'get', ...(ret !== undefined ? { ret } : {}) };
  }
  return {
    name: a.name.text,
    arity: 1,
    kind: 'set',
    params: a.parameters.map((p) => typeOf(p.type, a.getSourceFile())),
  };
}

function methodEntry(m: ClassMethod): ContractMethod {
  const sourceFile = m.getSourceFile();
  const ret = typeOf(m.type, sourceFile);
  return {
    name: (memberNameOf(m) as Identifier).text,
    arity: ownParameters(m).length,
    params: ownParameters(m).map((p) => typeOf(p.type, sourceFile)),
    ...(ret !== undefined ? { ret } : {}),
  };
}

function fieldEntries(struct: CollectedStruct): ContractMethod[] {
  if (struct.contract !== undefined) return [];
  return struct.decl.fields.flatMap((f): ContractMethod[] => [
    { name: f.name, arity: 0, kind: 'get', ret: f.type },
    ...(struct.readonlyFields?.has(f.name)
      ? []
      : [{ name: f.name, arity: 1, kind: 'set' as const, params: [f.type] }]),
  ]);
}

function classMethods(struct: CollectedStruct): ContractMethod[] {
  const unbind = pushTypeArguments(struct.binding);
  try {
    const methods = (struct.members?.methods ?? [])
      .filter((m) => !isStaticMember(m) && isIdentifier(memberNameOf(m)))
      .map(methodEntry);
    const accessors = (struct.members?.accessors ?? []).flatMap((a) => accessorEntry(a) ?? []);
    return [...methods, ...accessors, ...fieldEntries(struct)];
  } finally {
    unbind();
  }
}

export function methodsOf(
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
  seen: Set<string> = new Set(),
): ContractMethod[] {
  if (seen.has(struct.decl.name)) return [];
  seen.add(struct.decl.name);
  const inherited = (struct.bases ?? []).flatMap((b) => {
    const base = byName.get(b);
    return base === undefined ? [] : methodsOf(base, byName, seen);
  });
  return [...(struct.contract ?? []), ...classMethods(struct), ...inherited];
}

function abstractMembers(struct: CollectedStruct): ContractMethod[] {
  const unbind = pushTypeArguments(struct.binding);
  try {
    return (struct.classNode?.members ?? []).flatMap((m): ContractMethod[] => {
      const isAccessor = isGetAccessorDeclaration(m) || isSetAccessorDeclaration(m);
      if (!isAccessor && !isMethodDeclaration(m)) return [];
      if (m.modifiers?.some((x) => x.kind === SyntaxKind.AbstractKeyword) !== true) return [];
      const entry = isAccessor
        ? accessorEntry(m)
        : isIdentifier(m.name)
          ? methodEntry(m)
          : undefined;
      return entry === undefined ? [] : [entry];
    });
  } finally {
    unbind();
  }
}

export function declaredMember(
  struct: string,
  member: string,
  kind: ContractMethod['kind'],
  byName: ReadonlyMap<string, CollectedStruct>,
): ContractMethod | undefined {
  const origin = byName.get(struct);
  if (origin === undefined) return undefined;
  const own = [...(origin.contract ?? []), ...classMethods(origin), ...abstractMembers(origin)];
  return (
    own.find((m) => m.name === member && m.kind === kind) ??
    (origin.bases ?? []).flatMap((b) => declaredMember(b, member, kind, byName) ?? [])[0]
  );
}

function ancestors(name: string, byName: ReadonlyMap<string, CollectedStruct>): Set<string> {
  const out = new Set<string>();
  const visit = (n: string): void => {
    for (const b of byName.get(n)?.bases ?? []) {
      if (out.has(b)) continue;
      out.add(b);
      visit(b);
    }
  };
  visit(name);
  return out;
}

function fits(
  have: ShaderType | undefined,
  want: ShaderType | undefined,
  byName: ReadonlyMap<string, CollectedStruct>,
): boolean {
  if (have === undefined || want === undefined) return true;
  if (typeEq(have, want)) return true;
  return (
    have.kind === 'struct' && want.kind === 'struct' && ancestors(have.name, byName).has(want.name)
  );
}

export function methodFits(
  have: ContractMethod,
  want: ContractMethod,
  byName: ReadonlyMap<string, CollectedStruct>,
): boolean {
  if (have.name !== want.name || have.arity !== want.arity || have.kind !== want.kind) return false;
  if (!fits(have.ret, want.ret, byName)) return false;
  return (want.params ?? []).every((w, i) => fits(w, have.params?.[i], byName));
}

export function satisfies(
  have: readonly ContractMethod[],
  wanted: readonly ContractMethod[],
  weakAllowed: boolean,
  byName: ReadonlyMap<string, CollectedStruct>,
): boolean {
  const fitting = (m: ContractMethod) => have.some((h) => methodFits(h, m, byName));
  const required = wanted.filter((m) => m.optional !== true);
  const optional = wanted.filter((m) => m.optional === true);
  if (!required.every(fitting)) return false;
  if (!optional.every((m) => !have.some((h) => h.name === m.name) || fitting(m))) return false;
  return weakAllowed || required.length > 0 || optional.some(fitting);
}
