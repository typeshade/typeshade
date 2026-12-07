import ts from 'typescript';

export const OPTION_NAMES = ['interpolate', 'invariant', 'blend_src'] as const;

export type OptionName = (typeof OPTION_NAMES)[number];

export function optionNameOf(member: ts.TypeElement): OptionName | undefined {
  if (!ts.isPropertySignature(member)) return undefined;
  if (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name)) return undefined;
  return OPTION_NAMES.find((name) => name === (member.name as ts.Identifier).text);
}

export function optionMemberTypeOf(
  options: ts.TypeNode | undefined,
  name: OptionName,
): ts.TypeNode | undefined {
  if (options === undefined || !ts.isTypeLiteralNode(options)) return undefined;
  for (const member of options.members) {
    if (optionNameOf(member) === name) return (member as ts.PropertySignature).type;
  }
  return undefined;
}
