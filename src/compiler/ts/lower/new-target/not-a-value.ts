import { SyntaxKind } from 'typescript/ast';
import type {
  ClassDeclaration,
  EnumDeclaration,
  Identifier,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  findAncestor,
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionLike,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { namespaceMember } from '../../namespaces.js';
import { genericStaticSentence } from '../../class-names/generic-static.js';
import { firstStatic, isStaticsOnly, namedStatics, namespaceStaticSentence } from './statics.js';
import { scopedDeclaration, typeNamed } from './scope.js';
import { staticNameOf } from './statics.js';

export const isAbstract = (decl: ClassDeclaration): boolean =>
  decl.modifiers?.some((m) => m.kind === SyntaxKind.AbstractKeyword) ?? false;

export function enumSentence(decl: EnumDeclaration, shown: string, sourceFile: SourceFile): string {
  const first = decl.members.find((m) => isIdentifier(m.name))?.name.getText(sourceFile);
  return first === undefined
    ? `"${shown}" is an enum, whose values are its members.`
    : `"${shown}" is an enum, whose values are its members: ${shown}.${first}.`;
}

export function notAValueSentence(
  id: Identifier,
  sourceFile: SourceFile,
): string | null | undefined {
  let decl = scopedDeclaration(id);
  let name = id.text;
  let at: Node = id;
  for (; decl !== undefined && isModuleDeclaration(decl); at = at.parent) {
    const access = at.parent;
    if (!isPropertyAccessExpression(access) || access.expression !== at) break;
    const member = namespaceMember(decl, access.name.text);
    if (member === undefined) break;
    decl = member;
    name = `${name}.${access.name.text}`;
  }
  if (decl === undefined) {
    const type = typeNamed(id, name);
    if (type === 'type parameter') return `"${name}" is a type parameter, not a value.`;
    return type === undefined ? undefined : `"${name}" is a type, not a value.`;
  }
  const inNamespace = isModuleBlock(decl.parent);
  if (isEnumDeclaration(decl) && inNamespace) return null;
  if (isClassDeclaration(decl) && inNamespace && decl.name !== undefined) {
    const read = at.parent;
    const memberRead = isPropertyAccessExpression(read) && read.expression === at;
    const member = memberRead
      ? read.name.text
      : isStaticsOnly(decl)
        ? staticNameOf(firstStatic(decl), sourceFile)
        : undefined;
    if (member !== undefined) {
      const declared = namedStatics(decl).some((m) => staticNameOf(m, sourceFile) === member);
      return declared || !memberRead || decl.heritageClauses !== undefined
        ? namespaceStaticSentence(name, decl.name.text, member)
        : `"${name}" has no static member "${member}".`;
    }
  }
  if (isEnumDeclaration(decl)) return enumSentence(decl, name, sourceFile);
  if (isInterfaceDeclaration(decl) || isTypeAliasDeclaration(decl)) {
    return `"${name}" is a type, not a value.`;
  }
  if (isModuleDeclaration(decl)) {
    const body = decl.body;
    const constant =
      body !== undefined && isModuleBlock(body)
        ? body.statements
            .filter(isVariableStatement)
            .find((st) => st.modifiers?.some((m) => m.kind === SyntaxKind.ExportKeyword))
            ?.declarationList.declarations.find((d) => isIdentifier(d.name))
        : undefined;
    return constant === undefined
      ? `"${name}" is a namespace, not a value.`
      : `"${name}" is a namespace, not a value: its values are its members, ` +
          `${name}.${constant.name.getText(sourceFile)}.`;
  }
  if (!isClassDeclaration(decl)) return undefined;
  if (isAbstract(decl)) {
    return `"${name}" is an abstract class, not a value. Build a class that extends it.`;
  }
  const generic = isPropertyAccessExpression(id.parent)
    ? genericStaticSentence(id.parent)
    : undefined;
  if (generic !== undefined) return generic;
  const first = isStaticsOnly(decl) ? firstStatic(decl) : undefined;
  if (first !== undefined) {
    const member = `${name}.${staticNameOf(first, sourceFile)!}`;
    return (
      `"${name}" is a class of static members, not a value: its values are its members, ` +
      `${isPropertyDeclaration(first) ? member : `${member}(...)`}.`
    );
  }
  return findAncestor(id, isFunctionLike) === undefined
    ? `"${name}" is a class, not a value.`
    : `"${name}" is a class, not a value. Build one with "new ${name}(...)".`;
}
