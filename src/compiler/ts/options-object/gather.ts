import { ModifierFlags, SyntaxKind } from 'typescript/ast';
import type {
  ClassElement,
  EnumDeclaration,
  Identifier,
  Node,
  PropertyName,
  TypeElement,
  TypeNode,
} from 'typescript/ast';
import {
  isArrayTypeNode,
  isEnumDeclaration,
  isFunctionTypeNode,
  isIdentifier,
  isIntersectionTypeNode,
  isLiteralTypeNode,
  isMethodSignatureDeclaration,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isParenthesizedTypeNode,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSemicolonClassElement,
  isStringLiteral,
  isTemplateLiteralTypeNode,
  isTupleTypeNode,
  isTypeAliasDeclaration,
  isTypeLiteralNode,
  isTypeOperatorNode,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import { OPTION_NAMES, optionNameOf } from '../option-member.js';
import { declarationOf, type OptionsDeclaration } from './declared.js';
import { NON_OBJECT_TYPE_NAMES, UTILITY_TYPES } from './utility-types.js';
import { NO_BINDINGS, type Bindings, type OptionMember, type OptionsRefusal } from './types.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { declaredNameOf } from '../syntax/declared-name.js';

export interface Gathered {
  readonly members: OptionMember[];
  refusal: OptionsRefusal | undefined;
}

const empty = (): Gathered => ({ members: [], refusal: undefined });

const refused = (refusal: OptionsRefusal): Gathered => ({ members: [], refusal });

function absorb(into: Gathered, from: Gathered): void {
  into.members.push(...from.members);
  into.refusal ??= from.refusal;
}

function keyOf(name: PropertyName): string | undefined {
  return isIdentifier(name) ||
    isStringLiteral(name) ||
    isNumericLiteral(name) ||
    isNoSubstitutionTemplateLiteral(name)
    ? name.text
    : undefined;
}

function elementGathered(element: TypeElement | ClassElement, bindings: Bindings): Gathered {
  if (isSemicolonClassElement(element)) return empty();
  const written = declaredNameOf(element);
  const key = written === undefined ? undefined : keyOf(written);
  const name = optionNameOf(element);
  if (name !== undefined) {
    const hidden =
      isPropertyDeclaration(element) &&
      (getCombinedModifierFlags(element) &
        (ModifierFlags.Static | ModifierFlags.Private | ModifierFlags.Protected)) !==
        0;
    if (hidden) return refused({ kind: 'unsupported' });
    const type = (element as { type?: TypeNode }).type;
    return { members: [{ name, member: element, type, bindings }], refusal: undefined };
  }
  const isMember =
    isPropertySignatureDeclaration(element) ||
    isPropertyDeclaration(element) ||
    isMethodSignatureDeclaration(element);
  const namedLikeOption = key !== undefined && OPTION_NAMES.some((option) => option === key);
  if (key !== undefined && isMember && !namedLikeOption) return refused({ kind: 'key', key });
  return refused({ kind: 'unsupported' });
}

function bindingsOf(
  declaration: Exclude<OptionsDeclaration, EnumDeclaration>,
  args: readonly TypeNode[] | undefined,
  outer: Bindings,
): Bindings {
  const parameters = declaration.typeParameters ?? [];
  if (parameters.length === 0) return NO_BINDINGS;
  const out = new Map<string, TypeNode>();
  parameters.forEach((parameter, index) => {
    const written = args?.[index];
    const given =
      written !== undefined && isTypeReferenceNode(written) && isIdentifier(written.typeName)
        ? (outer.get(written.typeName.text) ?? written)
        : written;
    const node = given ?? parameter.defaultType;
    if (node !== undefined) out.set(parameter.name.text, node);
  });
  return out;
}

function undeclaredGathered(expression: Identifier): Gathered {
  const name = expression.text;
  if (UTILITY_TYPES.has(name)) return refused({ kind: 'unsupported' });
  if (NON_OBJECT_TYPE_NAMES.has(name)) return refused({ kind: 'notObject' });
  return refused({ kind: 'undeclared', name });
}

const NON_OBJECT_KEYWORDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.AnyKeyword,
  SyntaxKind.NeverKeyword,
  SyntaxKind.UnknownKeyword,
  SyntaxKind.VoidKeyword,
  SyntaxKind.UndefinedKeyword,
  SyntaxKind.StringKeyword,
  SyntaxKind.NumberKeyword,
  SyntaxKind.BooleanKeyword,
  SyntaxKind.BigIntKeyword,
  SyntaxKind.SymbolKeyword,
]);

function isNotObject(type: TypeNode): boolean {
  return (
    NON_OBJECT_KEYWORDS.has(type.kind) ||
    isLiteralTypeNode(type) ||
    isArrayTypeNode(type) ||
    isTupleTypeNode(type) ||
    isFunctionTypeNode(type) ||
    isTemplateLiteralTypeNode(type)
  );
}

function gatherNamed(
  expression: Node,
  args: readonly TypeNode[] | undefined,
  bindings: Bindings,
  trail: readonly string[],
): Gathered {
  if (!isIdentifier(expression)) return refused({ kind: 'unsupported' });
  const name = expression.text;
  const bound = bindings.get(name);
  if (bound !== undefined) return gatherType(bound, NO_BINDINGS, trail);
  const declaration = declarationOf(expression.getSourceFile(), name);
  if (declaration === undefined) return undeclaredGathered(expression);
  if (isEnumDeclaration(declaration)) return refused({ kind: 'notObject' });
  if (trail.includes(name)) return refused({ kind: 'unsupported' });
  const inner = bindingsOf(declaration, args, bindings);
  const next = [...trail, name];
  if (isTypeAliasDeclaration(declaration)) return gatherType(declaration.type, inner, next);
  const out = empty();
  for (const clause of declaration.heritageClauses ?? []) {
    if (clause.token !== SyntaxKind.ExtendsKeyword) continue;
    for (const base of clause.types)
      absorb(out, gatherNamed(heritageTarget(base), base.typeArguments, inner, next));
  }
  for (const element of declaration.members as readonly (TypeElement | ClassElement)[])
    absorb(out, elementGathered(element, inner));
  return out;
}

export function gatherType(type: TypeNode, bindings: Bindings, trail: readonly string[]): Gathered {
  if (isParenthesizedTypeNode(type)) return gatherType(type.type, bindings, trail);
  if (isTypeLiteralNode(type)) {
    const out = empty();
    for (const element of type.members) absorb(out, elementGathered(element, bindings));
    return out;
  }
  if (isIntersectionTypeNode(type)) {
    const out = empty();
    for (const part of type.types) absorb(out, gatherType(part, bindings, trail));
    return out;
  }
  if (isUnionTypeNode(type)) return refused({ kind: 'union' });
  if (isTypeReferenceNode(type))
    return gatherNamed(type.typeName, type.typeArguments, bindings, trail);
  if (isTypeOperatorNode(type) && type.operator === SyntaxKind.ReadonlyKeyword)
    return gatherType(type.type, bindings, trail);
  return refused({ kind: isNotObject(type) ? 'notObject' : 'unsupported' });
}
