import type { SourceFile, TypeElement, TypeNode } from 'typescript/ast';
import {
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodSignatureDeclaration,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import type { ContractMethod } from '../struct-model.js';
import { mapTsTypeToShaderType } from '../type-map.js';
import { optionalMarkOf } from './optional-mark.js';

export function typeOf(node: TypeNode | undefined, sourceFile: SourceFile) {
  return node === undefined ? undefined : mapTsTypeToShaderType(node, sourceFile, undefined);
}

export function contractMemberOf(
  member: TypeElement,
  sourceFile: SourceFile,
): ContractMethod | undefined {
  if (member.name === undefined || !isIdentifier(member.name)) return undefined;
  const name = member.name.text;
  if (isGetAccessorDeclaration(member)) {
    const ret = typeOf(member.type, sourceFile);
    return { name, arity: 0, kind: 'get', ...(ret !== undefined ? { ret } : {}) };
  }
  if (isSetAccessorDeclaration(member)) {
    return {
      name,
      arity: 1,
      kind: 'set',
      params: member.parameters.map((p) => typeOf(p.type, sourceFile)),
    };
  }
  if (!isMethodSignatureDeclaration(member)) return undefined;
  const ret = typeOf(member.type, sourceFile);
  return {
    name,
    arity: member.parameters.length,
    params: member.parameters.map((p) => typeOf(p.type, sourceFile)),
    ...(ret !== undefined ? { ret } : {}),
    ...(optionalMarkOf(member) !== undefined ? { optional: true as const } : {}),
  };
}
