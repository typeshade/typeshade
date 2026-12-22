import { SyntaxKind } from 'typescript/ast';
import type { SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { CollectedStruct } from '../struct-model.js';
import { methodsOf, satisfies } from './contract-members.js';
import { genericStructName } from '../generic-structs.js';
import { pushTypeArguments } from '../generics.js';
import { markTagged } from '../tagged/state.js';
import { heritageTarget } from '../syntax/heritage-target.js';

function implementsNames(struct: CollectedStruct, sourceFile: SourceFile): Set<string> {
  const names = new Set<string>();
  const unbind = pushTypeArguments(struct.binding);
  try {
    for (const h of struct.classNode?.heritageClauses ?? []) {
      if (h.token !== SyntaxKind.ImplementsKeyword) continue;
      for (const type of h.types) {
        const target = heritageTarget(type);
        if (!isIdentifier(target)) continue;
        const written = target.text;
        names.add(genericStructName(written, type.typeArguments, sourceFile) ?? written);
      }
    }
  } finally {
    unbind();
  }
  return names;
}

export function withContractSets(
  structs: readonly CollectedStruct[],
  sourceFile: SourceFile,
): CollectedStruct[] {
  const contracts = structs.filter((s) => s.contract !== undefined);
  if (contracts.length === 0) return [...structs];
  const byName = new Map(structs.map((s) => [s.decl.name, s]));
  for (const c of contracts) markTagged(sourceFile, c.decl.name);
  return structs.map((s) => {
    if (s.spelling !== 'class' || s.namespace === true || s.contract !== undefined) return s;
    const have = methodsOf(s, byName);
    const written = implementsNames(s, sourceFile);
    const joined = contracts
      .filter((c) => {
        if (written.has(c.decl.name)) return true;
        const wanted = methodsOf(c, byName);
        return (
          satisfies(have, wanted, c.decl.fields.length > 0, byName) &&
          c.decl.fields.every((f) => s.decl.fields.some((g) => g.name === f.name))
        );
      })
      .map((c) => c.decl.name)
      .filter((n) => !(s.bases ?? []).includes(n));
    return joined.length === 0 ? s : { ...s, bases: [...(s.bases ?? []), ...joined] };
  });
}
