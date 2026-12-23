import type { ClassElement, Identifier, TypeElement } from 'typescript/ast';
import {
  isIdentifier,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isStringLiteral,
} from 'typescript/ast/is';

export const OPTION_NAMES = ['interpolate', 'invariant', 'blend_src'] as const;

export type OptionName = (typeof OPTION_NAMES)[number];

export function optionNameOf(member: TypeElement | ClassElement): OptionName | undefined {
  if (!isPropertySignatureDeclaration(member) && !isPropertyDeclaration(member)) return undefined;
  if (!isIdentifier(member.name) && !isStringLiteral(member.name)) return undefined;
  return OPTION_NAMES.find((name) => name === (member.name as Identifier).text);
}
