import type { Declaration, TypeNode, TypeParameterDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isLiteralTypeNode,
  isNewExpression,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import { TYPE_PARAMETER_DOCS } from '../ambient/type-parameter-docs.js';
import { writtenText } from '../hover/ambient-library.js';
import { tidyTypeText } from '../hover/declared-types.js';
import { documentationOfDeclaration, tagsOfDeclaration } from '../hover/tags-of.js';
import type { TypeshadeSignatureHelp } from '../types.js';
import type { TypeArgumentsAt } from './call-at.js';

type Generic = Declaration & { readonly typeParameters: readonly TypeParameterDeclaration[] };

const isGeneric = (d: Declaration): d is Generic =>
  (isFunctionDeclaration(d) || isInterfaceDeclaration(d) || isTypeAliasDeclaration(d)) &&
  d.typeParameters !== undefined;

function declarationFor(
  declarations: readonly Declaration[],
  list: TypeArgumentsAt,
): Generic | undefined {
  const called = isCallExpression(list.owner) || isNewExpression(list.owner);
  const generics = declarations.filter(isGeneric);
  const inPlace = generics.filter((d) => isFunctionDeclaration(d) === called);
  const candidates = inPlace.length > 0 ? inPlace : generics;
  const accepting = candidates.filter((d) => d.typeParameters.length >= list.argumentCount);
  return (accepting.length > 0 ? accepting : candidates).reduce<Generic | undefined>(
    (best, d) =>
      best === undefined || d.typeParameters.length > best.typeParameters.length ? d : best,
    undefined,
  );
}

const isDocumented = (declaration: Declaration): boolean =>
  tagsOfDeclaration(declaration).some((t) => t.name === 'typeParam');

const isPlainDefault = (node: TypeNode): boolean =>
  isLiteralTypeNode(node) || (isTypeReferenceNode(node) && node.typeArguments === undefined);

function labelOf(parameter: TypeParameterDeclaration): string {
  const { defaultType } = parameter;
  if (defaultType === undefined) return parameter.name.text;
  return isPlainDefault(defaultType)
    ? `${parameter.name.text} = ${tidyTypeText(writtenText(defaultType))}`
    : `${parameter.name.text}?`;
}

export function ambientTypeArgumentHelp(
  symbol: Symbol,
  declarations: readonly Declaration[],
  list: TypeArgumentsAt,
): TypeshadeSignatureHelp | undefined {
  const declaration = declarationFor(declarations, list);
  if (declaration === undefined) return undefined;
  const described = [declaration, ...declarations].find(isDocumented) ?? declaration;
  const tags = tagsOfDeclaration(described);
  const parameters = declaration.typeParameters.map((p) => ({
    label: labelOf(p),
    documentation:
      tags.find((t) => t.name === 'typeParam' && t.parameter === p.name.text)?.text ||
      TYPE_PARAMETER_DOCS[symbol.name]?.find((t) => t.name === p.name.text)?.text,
  }));
  return {
    signatures: [
      {
        label: `${symbol.name}<${parameters.map((p) => p.label).join(', ')}>`,
        documentation: documentationOfDeclaration(described) || undefined,
        parameters,
      },
    ],
    activeSignature: 0,
    activeParameter: list.argumentIndex,
  };
}
