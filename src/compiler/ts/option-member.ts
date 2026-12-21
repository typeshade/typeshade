import { ts } from './api/index.js';

export const OPTION_NAMES = ['interpolate', 'invariant', 'blend_src'] as const;

export type OptionName = (typeof OPTION_NAMES)[number];

export function optionNameOf(member: ts.TypeElement | ts.ClassElement): OptionName | undefined {
  if (!ts.isPropertySignature(member) && !ts.isPropertyDeclaration(member)) return undefined;
  if (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name)) return undefined;
  return OPTION_NAMES.find((name) => name === (member.name as ts.Identifier).text);
}
