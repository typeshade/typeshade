import ts from 'typescript';
import { typeEq, type ShaderType } from '../../../core/ir/types.js';
import { isStaticMember } from '../class-names.js';
import { pushTypeArguments } from '../generics.js';
import type { CollectedStruct, ContractMethod } from '../struct-model.js';
import { mapTsTypeToShaderType } from '../type-map.js';

function typeOf(node: ts.TypeNode | undefined, sourceFile: ts.SourceFile) {
  return node === undefined ? undefined : mapTsTypeToShaderType(node, sourceFile, undefined);
}

function classMethods(struct: CollectedStruct): ContractMethod[] {
  const unbind = pushTypeArguments(struct.binding);
  try {
    return (struct.members?.methods ?? [])
      .filter((m) => !isStaticMember(m) && ts.isIdentifier(m.name))
      .map((m) => {
        const sourceFile = m.getSourceFile();
        const ret = typeOf(m.type, sourceFile);
        return {
          name: (m.name as ts.Identifier).text,
          arity: m.parameters.length,
          params: m.parameters.map((p) => typeOf(p.type, sourceFile)),
          ...(ret !== undefined ? { ret } : {}),
        };
      });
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
  if (have.name !== want.name || have.arity !== want.arity) return false;
  if (!fits(have.ret, want.ret, byName)) return false;
  return (want.params ?? []).every((w, i) => fits(w, have.params?.[i], byName));
}
