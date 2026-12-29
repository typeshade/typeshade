import type { InterfaceDeclaration, SourceFile, TypeAliasDeclaration } from 'typescript/ast';
import { isTypeAliasDeclaration, isTypeLiteralNode } from 'typescript/ast/is';
import type { CollectedStruct } from '../struct-model.js';
import { mapTsTypeToShaderType } from '../type-map.js';

export interface NamedStruct {
  readonly name: string;
  readonly alias: boolean;
}

export function structNamedBy(
  decl: InterfaceDeclaration | TypeAliasDeclaration,
  collected: readonly CollectedStruct[],
  sourceFile: SourceFile,
): NamedStruct | undefined {
  const collectedAs = (name: string): boolean => collected.some((s) => s.decl.name === name);
  if (!isTypeAliasDeclaration(decl) || isTypeLiteralNode(decl.type)) {
    const name = decl.name.text;
    const own = collected.some((s) => s.decl.name === name && s.namespace !== true);
    return own ? { name, alias: false } : undefined;
  }
  const target = mapTsTypeToShaderType(decl.type, sourceFile);
  return target?.kind === 'struct' && collectedAs(target.name)
    ? { name: target.name, alias: true }
    : undefined;
}
