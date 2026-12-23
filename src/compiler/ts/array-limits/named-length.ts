import type { EntityName, Node, SourceFile, TypeNode, VariableDeclaration } from 'typescript/ast';
import {
  isEnumMember,
  isIdentifier,
  isNumericLiteral,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isHostGlobalDeclaration } from '../host-functions/global-declaration.js';
import { sizedByHost } from '../host-functions/refusals.js';
import {
  constantNamed,
  declarationNamed,
  isConstant,
  isOverride,
} from '../lower/array-constructor/constant-named.js';
import { held, memberValue } from '../lower/array-constructor/field-length.js';
import { unparenthesized } from '../lower/array-constructor/form.js';
import { aliasTargetsOf } from '../type-map/alias-targets.js';
import { writtenText } from '../written-context.js';
import { constantFault } from './length-fault.js';
import { lengthNameOf, type LengthName } from './length-name.js';
import { writtenLength } from './written-length.js';

export type NamedLength =
  | { readonly kind: 'length'; readonly value: number; readonly ofConstant: boolean }
  | { readonly kind: 'override'; readonly name: string }
  | { readonly kind: 'refused'; readonly sentence: string; readonly ofConstant: boolean };

const refused = (name: EntityName, reason: string, shown = writtenText(name)): NamedLength => ({
  kind: 'refused',
  ofConstant: isConstant(declarationNamed(name)),
  sentence: `"${shown}" is not the length of an array: ${reason}.`,
});

export function isTypeParameterAt(name: EntityName): boolean {
  if (!isIdentifier(name)) return false;
  for (let at: Node | undefined = name.parent; at !== undefined; at = at.parent) {
    const parameters = (at as { typeParameters?: readonly { name: { text: string } }[] })
      .typeParameters;
    if (parameters?.some((p) => p.name.text === name.text) === true) return true;
  }
  return false;
}

function hasLiteralType(d: VariableDeclaration, seen = new Set<Node>()): boolean {
  if (d.type !== undefined || d.initializer === undefined || seen.has(d)) return false;
  seen.add(d);
  const value = unparenthesized(d.initializer);
  if (isNumericLiteral(value)) return true;
  const next = constantNamed(value);
  return next !== undefined && hasLiteralType(next, seen);
}

function lengthOfConstant(
  name: EntityName,
  constant: VariableDeclaration,
  given?: number,
): NamedLength {
  const value = held(constant)?.value;
  if (given !== undefined && value !== undefined && given !== value)
    return refused(name, `it is ${value}, and its type gives ${given}`);
  return value === undefined
    ? refused(name, constantFault(constant))
    : lengthOfValue(name, value, true);
}

function lengthOfValue(name: EntityName, value: number, ofConstant: boolean): NamedLength {
  if (value === 0)
    return refused(name, 'it is 0, and an array with no elements is not supported yet');
  return value < 0
    ? refused(name, `it is ${value}, and a length is 1 or more`)
    : { kind: 'length', value, ofConstant };
}

function lengthOfAlias(
  name: EntityName,
  alias: TypeNode,
  sourceFile: SourceFile,
  seen: ReadonlySet<TypeNode>,
): NamedLength {
  const value = writtenLength(alias);
  if (value !== undefined) return { kind: 'length', value, ofConstant: false };
  const next = seen.has(alias) ? undefined : lengthNameOf(alias);
  if (next === undefined) return refused(name, 'it is a type that is no single number');
  const found = namedLength(next, sourceFile, new Set([...seen, alias]));
  if (found.kind === 'refused' && !next.queried)
    return refused(name, 'it is a type that is no single number');
  return found.kind === 'override' ? found : { ...found, ofConstant: false };
}

function lengthOfQuery(name: EntityName, constant: VariableDeclaration): NamedLength {
  if (hasLiteralType(constant)) return lengthOfConstant(name, constant);
  const shown = writtenText(name);
  return refused(
    name,
    `TypeScript gives it a type that holds every number. Write array<T, ${shown}>`,
    `typeof ${shown}`,
  );
}

export function namedLength(
  { name, queried, given }: LengthName,
  sourceFile: SourceFile,
  seen: ReadonlySet<TypeNode> = new Set(),
): NamedLength {
  if (!queried && isTypeParameterAt(name))
    return refused(name, 'it is a type parameter, which names a type (Rule 8.9)');
  const value = declarationNamed(name);
  if (isConstant(value) && isHostGlobalDeclaration(value))
    return { kind: 'refused', sentence: sizedByHost(writtenText(name)), ofConstant: true };
  if (isConstant(value) && isOverride(value) && !isIdentifier(name))
    return refused(name, 'an override of a namespace is not supported yet as the size of an array');
  if (isConstant(value) && isOverride(value)) return { kind: 'override', name: name.getText() };
  const alias =
    !queried && isIdentifier(name) ? aliasTargetsOf(sourceFile).get(name.text) : undefined;
  if (alias !== undefined)
    return isConstant(value)
      ? refused(name, 'it is a type and a constant, so it has two meanings. Rename one of them')
      : lengthOfAlias(name, alias, sourceFile, seen);
  if (isConstant(value))
    return queried ? lengthOfQuery(name, value) : lengthOfConstant(name, value, given);
  if (value !== undefined && (isParameterDeclaration(value) || isVariableDeclaration(value)))
    return refused(
      name,
      `it is a ${isVariableDeclaration(value) ? 'variable' : 'parameter'}, so it can have more ` +
        'than one value. A length is a number or a const',
    );
  if (value !== undefined && isEnumMember(value)) {
    const held = memberValue(value)?.value;
    return held === undefined
      ? refused(name, 'the value of this enum member is not supported yet in a written array type')
      : lengthOfValue(name, held, false);
  }
  return refused(
    name,
    value === undefined
      ? 'it names no value here. A length is a number or a const'
      : 'it names no constant. A length is a number or a const',
  );
}
