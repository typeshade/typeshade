import { ts } from '../api/index.js';
import type { ContractMethod } from '../struct-model.js';
import { mapTsTypeToShaderType } from '../type-map.js';

export function typeOf(node: ts.TypeNode | undefined, sourceFile: ts.SourceFile) {
  return node === undefined ? undefined : mapTsTypeToShaderType(node, sourceFile, undefined);
}

export function contractMemberOf(
  member: ts.TypeElement,
  sourceFile: ts.SourceFile,
): ContractMethod | undefined {
  if (member.name === undefined || !ts.isIdentifier(member.name)) return undefined;
  const name = member.name.text;
  if (ts.isGetAccessorDeclaration(member)) {
    const ret = typeOf(member.type, sourceFile);
    return { name, arity: 0, kind: 'get', ...(ret !== undefined ? { ret } : {}) };
  }
  if (ts.isSetAccessorDeclaration(member)) {
    return {
      name,
      arity: 1,
      kind: 'set',
      params: member.parameters.map((p) => typeOf(p.type, sourceFile)),
    };
  }
  if (!ts.isMethodSignature(member)) return undefined;
  const ret = typeOf(member.type, sourceFile);
  return {
    name,
    arity: member.parameters.length,
    params: member.parameters.map((p) => typeOf(p.type, sourceFile)),
    ...(ret !== undefined ? { ret } : {}),
    ...(member.questionToken !== undefined ? { optional: true as const } : {}),
  };
}
