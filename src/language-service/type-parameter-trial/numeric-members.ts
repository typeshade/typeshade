import { SyntaxKind } from 'typescript/ast';
import type { Identifier, TypeNode, TypeParameterDeclaration } from 'typescript/ast';
import {
  isIdentifier,
  isParenthesizedTypeNode,
  isTypeAliasDeclaration,
  isTypeParameterDeclaration,
  isTypeReferenceNode,
  isUnionTypeNode,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Checker } from 'typescript/sync';
import { HANDLE_TYPE_NAMES, lookupTypeName } from '../../compiler/ts/type-map.js';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';

const NUMBER_MEMBERS = ['f32', 'i32', 'u32', 'f64'] as const;

export type ConstraintMember = string | TypeParameterDeclaration;

function isNumericTypeName(name: string): boolean {
  if (HANDLE_TYPE_NAMES.has(name)) return false;
  const type = lookupTypeName(name);
  if (type === undefined) return false;
  if (type.kind === 'scalar') return type.scalar !== 'bool';
  if (type.kind === 'vec') return type.elem !== 'bool';
  return type.kind === 'f64' || type.kind === 'vec64' || type.kind === 'mat';
}

function declarationOf(checker: Checker, name: Identifier) {
  const symbol = checker.getSymbolAtLocation(name);
  const target =
    symbol !== undefined && (symbol.flags & SymbolFlags.Alias) !== 0
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  return target?.declarations[0]?.resolve();
}

function membersOfType(
  checker: Checker,
  type: TypeNode,
  open: ReadonlySet<unknown>,
): readonly ConstraintMember[] | undefined {
  if (isParenthesizedTypeNode(type)) return membersOfType(checker, type.type, open);
  if (isUnionTypeNode(type)) {
    const parts = type.types.map((part) => membersOfType(checker, part, open));
    return parts.every((part) => part !== undefined) ? parts.flat() : undefined;
  }
  if (type.kind === SyntaxKind.NumberKeyword) return NUMBER_MEMBERS;
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return undefined;
  const declaration = declarationOf(checker, type.typeName);
  if (declaration === undefined || open.has(declaration)) return undefined;
  if (isTypeParameterDeclaration(declaration)) return [declaration];
  if (declaration.getSourceFile().fileName === AMBIENT_PROGRAM_PATH) {
    return type.typeArguments === undefined && isNumericTypeName(type.typeName.text)
      ? [type.typeName.text]
      : undefined;
  }
  return isTypeAliasDeclaration(declaration) && declaration.typeParameters === undefined
    ? membersOfType(checker, declaration.type, new Set([...open, declaration]))
    : undefined;
}

export class NumericMembers {
  private readonly known = new Map<
    TypeParameterDeclaration,
    readonly ConstraintMember[] | undefined
  >();

  constructor(private readonly checker: Checker) {}

  of(parameter: TypeParameterDeclaration): readonly ConstraintMember[] | undefined {
    if (!this.known.has(parameter)) this.known.set(parameter, this.read(parameter));
    return this.known.get(parameter);
  }

  private read(parameter: TypeParameterDeclaration): readonly ConstraintMember[] | undefined {
    this.known.set(parameter, undefined);
    if (parameter.constraint === undefined) return undefined;
    const members = membersOfType(this.checker, parameter.constraint, new Set());
    const numeric = members?.every(
      (member) => typeof member === 'string' || this.of(member) !== undefined,
    );
    return numeric === true ? members : undefined;
  }
}
