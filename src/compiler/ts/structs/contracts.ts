import ts from 'typescript';
import { isStaticMember } from '../class-names.js';
import type { CollectedStruct, ContractMethod } from '../struct-model.js';
import { markTagged } from '../tagged/state.js';

function methodsOf(
  struct: CollectedStruct,
  byName: ReadonlyMap<string, CollectedStruct>,
  seen: Set<string> = new Set(),
): ContractMethod[] {
  if (seen.has(struct.decl.name)) return [];
  seen.add(struct.decl.name);
  const own: ContractMethod[] = [
    ...(struct.contract ?? []),
    ...(struct.members?.methods ?? [])
      .filter((m) => !isStaticMember(m) && ts.isIdentifier(m.name))
      .map((m) => ({ name: (m.name as ts.Identifier).text, arity: m.parameters.length })),
  ];
  const inherited = (struct.bases ?? []).flatMap((b) => {
    const base = byName.get(b);
    return base === undefined ? [] : methodsOf(base, byName, seen);
  });
  return [...own, ...inherited];
}

function implementsNames(struct: CollectedStruct): Set<string> {
  const names = new Set<string>();
  for (const h of struct.classNode?.heritageClauses ?? []) {
    if (h.token !== ts.SyntaxKind.ImplementsKeyword) continue;
    for (const type of h.types)
      if (ts.isIdentifier(type.expression)) names.add(type.expression.text);
  }
  return names;
}

export function withContractSets(
  structs: readonly CollectedStruct[],
  sourceFile: ts.SourceFile,
): CollectedStruct[] {
  const contracts = structs.filter((s) => s.contract !== undefined);
  if (contracts.length === 0) return [...structs];
  const byName = new Map(structs.map((s) => [s.decl.name, s]));
  for (const c of contracts) markTagged(sourceFile, c.decl.name);
  return structs.map((s) => {
    if (s.spelling !== 'class' || s.namespace === true || s.contract !== undefined) return s;
    const have = methodsOf(s, byName);
    const written = implementsNames(s);
    const joined = contracts
      .filter((c) => {
        if (written.has(c.decl.name)) return true;
        const wanted = methodsOf(c, byName);
        return (
          wanted.every((m) => have.some((h) => h.name === m.name && h.arity === m.arity)) &&
          c.decl.fields.every((f) => s.decl.fields.some((g) => g.name === f.name))
        );
      })
      .map((c) => c.decl.name)
      .filter((n) => !(s.bases ?? []).includes(n));
    return joined.length === 0 ? s : { ...s, bases: [...(s.bases ?? []), ...joined] };
  });
}
