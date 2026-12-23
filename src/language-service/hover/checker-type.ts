import type { Node } from 'typescript/ast';
import { TypeFlags, type LiteralType, type Type, type TypeReference } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { spelledType } from './call-line.js';

const UNKNOWN = TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never;

export function checkerTypeName(view: ProgramView, type: Type, at: Node): string | undefined {
  if ((type.flags & UNKNOWN) !== 0) return undefined;
  if ((type.flags & TypeFlags.TypeParameter) !== 0) return type.getSymbol()?.name;
  const base = view.checker.getBaseTypeOfLiteralType(type);
  if ((base.flags & TypeFlags.NumberLike) !== 0) return 'f32';
  if ((base.flags & TypeFlags.BooleanLike) !== 0) return 'bool';
  const alias = base.getAliasSymbol();
  if (alias !== undefined) {
    const args = base.getAliasTypeArguments();
    return args.length === 0 ? alias.name : appliedName(view, alias.name, args, at);
  }
  if (base.isTypeReference()) {
    const name = base.getSymbol()?.name;
    const args = view.checker.getTypeArguments(base as TypeReference);
    if (args.length > 0) {
      return name === undefined
        ? undefined
        : appliedName(view, name === 'Array' ? 'array' : name, args, at);
    }
  }
  if (base.isUnionType()) {
    const members = base.getTypes().map((member) => checkerTypeName(view, member, at));
    return members.includes(undefined) ? undefined : [...new Set(members)].join(' | ');
  }
  return base.getSymbol()?.name.startsWith('__') ? undefined : spelledType(view, base, at);
}

function appliedName(
  view: ProgramView,
  name: string,
  args: readonly Type[],
  at: Node,
): string | undefined {
  const written = args.map((arg, i) => {
    if (name !== 'array' || i === 0) return checkerTypeName(view, arg, at);
    return (arg.flags & TypeFlags.NumberLiteral) !== 0 ? String((arg as LiteralType).value) : '';
  });
  if (written.includes(undefined)) return undefined;
  return `${name}<${written.filter((text) => text !== '').join(', ')}>`;
}
