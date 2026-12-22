import { getTouchingPropertyName } from 'typescript/ast';
import type { Node, SourceFile } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isLiteralTypeNode,
  isPropertyAccessExpression,
  isQualifiedName,
  isStringLiteral,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { nodeAtPosition } from '../positions.js';
import type { ProgramView } from '../session/program-view.js';
import { pickDeclarationsAt } from '../swizzle/vector-declarations.js';
import { declaresType, isTypeOnlyDeclaration } from './declaration-kinds.js';
import { decoratorSitesAt } from './decorator-sites.js';
import { siteOfDeclaration, type DefinitionSite } from './definition-site.js';
import { definitionSitesOf } from './definition-sites.js';
import { guardedDecoratorAt } from './guarded-decorator.js';

function builtinTypeReferenceAt(sourceFile: SourceFile, offset: number) {
  const node = nodeAtPosition(sourceFile, offset);
  if (!isStringLiteral(node) || !isLiteralTypeNode(node.parent)) return undefined;
  const reference = node.parent.parent;
  const isTypeArgument =
    isTypeReferenceNode(reference) && reference.typeArguments?.includes(node.parent) === true;
  return isTypeArgument && isIdentifier(reference.typeName) && reference.typeName.text === 'builtin'
    ? reference
    : undefined;
}

function isTypePosition(node: Node): boolean {
  let current: Node = node;
  while (isQualifiedName(current.parent) && current.parent.right === current) {
    current = current.parent;
  }
  return isTypeReferenceNode(current.parent) && current.parent.typeName === current;
}

function calledSiteAt(view: ProgramView, node: Node): DefinitionSite | undefined {
  const callee =
    isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node;
  const call = callee.parent;
  if (!isCallExpression(call) || call.expression !== callee) return undefined;
  const resolved = view.checker.getResolvedSignature(call)?.declaration?.resolve(view.project);
  return resolved === undefined ? undefined : siteOfDeclaration(resolved);
}

export function definitionEntriesAt(
  view: ProgramView,
  sourceFile: SourceFile,
  offset: number,
): readonly DefinitionSite[] {
  const decorator = guardedDecoratorAt(sourceFile, offset);
  if (decorator !== undefined) return decoratorSitesAt(view, decorator, offset);
  const reference = builtinTypeReferenceAt(sourceFile, offset);
  if (reference !== undefined) {
    const symbol = view.checker.getSymbolAtLocation(reference.typeName);
    return (symbol?.declarations ?? [])
      .flatMap((handle) => handle.resolve(view.project) ?? [])
      .filter(isTypeOnlyDeclaration)
      .map(siteOfDeclaration);
  }
  const node = getTouchingPropertyName(sourceFile, offset);
  const picked = pickDeclarationsAt(view, node);
  if (picked.length > 0) return picked.map(siteOfDeclaration);
  const definitions = definitionSitesOf(view, node);
  if (!isIdentifier(node)) return definitions;
  if (isTypePosition(node)) return definitions.filter((d) => declaresType(d.declaration));
  const values = definitions.filter((d) => !isTypeOnlyDeclaration(d.declaration));
  const target = calledSiteAt(view, node);
  const chosen =
    target === undefined
      ? []
      : values.filter((d) => d.path === target.path && d.start === target.start);
  return chosen.length > 0 ? chosen : values;
}
