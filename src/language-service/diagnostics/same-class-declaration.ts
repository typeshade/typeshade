import { SyntaxKind } from 'typescript/ast';
import type {
  ClassElement,
  ClassLikeDeclaration,
  Declaration,
  ModifierLike,
  Node,
} from 'typescript/ast';
import {
  canHaveModifiers,
  isClassElement,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isIdentifier,
  isPrivateIdentifier,
} from 'typescript/ast/is';
import { getNameOfDeclaration } from 'typescript/ast/utils';
import { isClassOrInterfaceType, isIntersectionType, isTypeReference } from 'typescript/sync';
import type { Type } from 'typescript/sync';
import { nodeAtPosition } from '../positions.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from '../types.js';
import { DUPLICATE_CODES, MEMBER_CODES, UNIMPLEMENTED_CODES } from './code-sets.js';
import type { DiagnosticFilterContext } from './types.js';

const modifiersOf = (member: ClassElement): readonly ModifierLike[] =>
  (canHaveModifiers(member) ? member.getModifiers() : undefined) ?? [];

function memberAt(
  context: DiagnosticFilterContext,
  span: TypeshadeTextSpan,
): ClassElement | undefined {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, span.start);
  while (node !== undefined && !(isClassElement(node) && isClassLikeDeclaration(node.parent))) {
    node = node.parent;
  }
  if (node === undefined) return undefined;
  const member = node;
  const parts: readonly (Node | undefined)[] = [
    member,
    getNameOfDeclaration(member as Declaration),
    ...modifiersOf(member),
  ];
  return parts.some((p) => p?.getStart(context.sourceFile) === span.start) ? member : undefined;
}

function memberKey(member: ClassElement): string | undefined {
  const isStatic = modifiersOf(member).some((m) => m.kind === SyntaxKind.StaticKeyword);
  if (isConstructorDeclaration(member)) return 'constructor';
  const name = getNameOfDeclaration(member as Declaration);
  if (name === undefined || !(isIdentifier(name) || isPrivateIdentifier(name))) {
    return undefined;
  }
  return `${isStatic ? 'static ' : ''}${name.text}`;
}

function extendsClass(
  context: DiagnosticFilterContext,
  derived: ClassLikeDeclaration,
  base: ClassLikeDeclaration,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const seen = new Set<Type>();
  const reaches = (type: Type): boolean => {
    if (seen.has(type)) return false;
    seen.add(type);
    if (isIntersectionType(type)) return type.getTypes().some(reaches);
    if (type.getSymbol()?.declarations.some((handle) => handle.resolve() === base) === true) {
      return true;
    }
    const target = isTypeReference(type) ? type.getTarget() : type;
    return isClassOrInterfaceType(target) && checker.getBaseTypes(target).some(reaches);
  };
  const type = checker.getTypeAtLocation(derived);
  return isClassOrInterfaceType(type) && checker.getBaseTypes(type).some(reaches);
}

export function sameClassDeclaration(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  error: TypeshadeDiagnostic,
): boolean | undefined {
  const code = diagnostic.code;
  if (typeof code !== 'number') return undefined;
  if (MEMBER_CODES.has(code) || DUPLICATE_CODES.has(code)) {
    const member = memberAt(context, diagnostic.span);
    const other = memberAt(context, error.span);
    if (member === undefined || other === undefined) return false;
    const key = memberKey(member);
    return (
      member === other ||
      (member.parent === other.parent && key !== undefined && key === memberKey(other))
    );
  }
  if (UNIMPLEMENTED_CODES.has(code)) {
    if (
      diagnostic.span.start === error.span.start &&
      diagnostic.span.length === error.span.length
    ) {
      return true;
    }
    const member = memberAt(context, error.span);
    if (member === undefined) return false;
    if (!modifiersOf(member).some((m) => m.kind === SyntaxKind.AbstractKeyword)) return false;
    const named = nodeAtPosition(context.sourceFile, diagnostic.span.start).parent;
    return (
      named !== undefined &&
      isClassLikeDeclaration(named) &&
      isClassLikeDeclaration(member.parent) &&
      extendsClass(context, named, member.parent)
    );
  }
  return undefined;
}
