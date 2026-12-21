import type { Node } from 'typescript/ast';
import { TypeFlags, isIntersectionType, isUnionType } from 'typescript/sync';
import type { Checker, Type } from 'typescript/sync';
import type { ShapeContext } from '../types.js';

export interface DeclaredType {
  name: string;
  at: string;
  anonymous: boolean;
  external: boolean;
}

const ANONYMOUS_SYMBOL_NAMES = new Set(['__type', '__object']);

export function lineOf(node: Node): number {
  const source = node.getSourceFile();
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function constituentsOf(type: Type): readonly Type[] | undefined {
  return isUnionType(type) || isIntersectionType(type) ? type.getTypes() : undefined;
}

export function isObjectLike(checker: Checker, type: Type): boolean {
  const parts = constituentsOf(type);
  if (parts !== undefined) return parts.every((part) => isObjectLike(checker, part));
  if (!(type.flags & TypeFlags.Object)) return false;
  return (
    !checker.isArrayType(type) &&
    !checker.isTupleType(type) &&
    type.getCallSignatures().length === 0
  );
}

export function declaredTypeOf(ctx: ShapeContext, type: Type): DeclaredType | undefined {
  const parts = constituentsOf(type) ?? [type];
  const symbol =
    type.getAliasSymbol() ??
    type.getSymbol() ??
    parts
      .map((part) => part.getAliasSymbol() ?? part.getSymbol())
      .find((found) => found !== undefined);
  const declaration = symbol?.declarations[0]?.resolve();
  if (symbol === undefined || declaration === undefined) return undefined;
  const anonymous = ANONYMOUS_SYMBOL_NAMES.has(symbol.name);
  const declaredIn = declaration.getSourceFile();
  return {
    external: declaredIn.isDeclarationFile || !ctx.rel(declaredIn).startsWith('src/'),
    name: anonymous ? '(anonymous)' : symbol.name,
    at: `${ctx.rel(declaration.getSourceFile())}:${lineOf(declaration)}`,
    anonymous,
  };
}
