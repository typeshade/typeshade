import type { Expression, Node } from 'typescript/ast';
import { isIdentifier, isPropertyAccessExpression } from 'typescript/ast/is';
import { isUnionType, isIntersectionType, TypeFlags } from 'typescript/sync';
import type { Checker, Type } from 'typescript/sync';
import { AMBIENT_PROGRAM_PATH } from '../session/program-paths.js';
import { GPU_BRAND_TAG_NAMES } from './gpu-tables.js';

// Why: TypeScript escapes a unique-symbol key as `__@tag@id`, and the id moves with its version.
export const UNIQUE_SYMBOL_PROPERTY = /^__@(.+)@\d+$/;

export const TYPE_PARAMETER_SHAPE_PREFIX = 'typeParameter:';

export function brandedPropertiesOf(type: Type) {
  return type.getProperties().filter((property) => {
    const tag = UNIQUE_SYMBOL_PROPERTY.exec(property.name)?.[1];
    return tag !== undefined && GPU_BRAND_TAG_NAMES.has(tag);
  });
}

export function membersOf(type: Type): readonly Type[] {
  return isUnionType(type) ? type.getTypes() : [type];
}

export function isScalarNumberType(type: Type): boolean {
  if ((type.flags & TypeFlags.NumberLike) !== 0) return true;
  return isIntersectionType(type) && type.getTypes().some(isScalarNumberType);
}

function isDeclaredByTheAuthor(type: Type): boolean {
  const declaration = type.getSymbol()?.declarations[0]?.resolve();
  return declaration !== undefined && declaration.getSourceFile().fileName !== AMBIENT_PROGRAM_PATH;
}

export function isInsideGeneric(node: Node): boolean {
  for (let at: Node | undefined = node; at !== undefined; at = at.parent) {
    if ('typeParameters' in at && at.typeParameters !== undefined) return true;
  }
  return false;
}

export function typeAsDeclared(checker: Checker, expression: Expression): Type {
  if (
    (isIdentifier(expression) || isPropertyAccessExpression(expression)) &&
    isInsideGeneric(expression)
  ) {
    const symbol = checker.getSymbolAtLocation(expression);
    const declared = symbol && checker.getTypeOfSymbol(symbol);
    if (declared?.isTypeParameter() === true) return declared;
  }
  return checker.getTypeAtLocation(expression);
}

export interface NumericTypeParameter {
  readonly shape: string;
  readonly members: readonly Type[];
}

export function scalarAdmittingTypeParameter(
  checker: Checker,
  type: Type,
): NumericTypeParameter | undefined {
  if (!type.isTypeParameter() || !isDeclaredByTheAuthor(type)) return undefined;
  const constraint = checker.getBaseConstraintOfType(type);
  if (constraint === undefined) return undefined;
  const members = membersOf(constraint);
  const numeric = members.every(
    (member) => isScalarNumberType(member) || brandedPropertiesOf(member).length > 0,
  );
  if (!numeric || !members.some(isScalarNumberType)) return undefined;
  let root: Type = type;
  for (
    let next = checker.getConstraintOfTypeParameter(type);
    next?.isTypeParameter() === true;
    next = checker.getConstraintOfTypeParameter(next)
  ) {
    root = next;
  }
  return { shape: `${TYPE_PARAMETER_SHAPE_PREFIX}${root.id}`, members };
}
