import ts from 'typescript';
import { isValueConstructor } from '../lower/constructors.js';
import type { Unit } from './types.js';

export interface NamedUse {
  readonly id: ts.Identifier;
  readonly span?: ts.Node;
  readonly unit: Unit;
  readonly name: string;
}

const spelledAsDeclared = (use: NamedUse): boolean =>
  use.span === undefined && use.id.text === use.name;

const isFunctionValue = (e: ts.Expression | undefined): boolean =>
  e !== undefined &&
  (ts.isParenthesizedExpression(e)
    ? isFunctionValue(e.expression)
    : ts.isArrowFunction(e) || ts.isFunctionExpression(e));

const declaresCallable = (unit: Unit, name: string): boolean =>
  unit.fixedName === undefined &&
  (ts.isFunctionDeclaration(unit.stmt) ||
    unit.names.some(
      ({ text, parent }) =>
        text === name && ts.isVariableDeclaration(parent) && isFunctionValue(parent.initializer),
    ));

const namesType = (use: NamedUse): boolean => ts.isTypeReferenceNode((use.span ?? use.id).parent);

const isCallee = ({ id }: NamedUse): boolean =>
  ts.isCallExpression(id.parent) && id.parent.expression === id;

export const readsUnderAnotherName = (use: NamedUse): boolean =>
  !spelledAsDeclared(use) &&
  !namesType(use) &&
  isValueConstructor(use.name) &&
  declaresCallable(use.unit, use.name);

export const readsConstructor = (use: NamedUse): boolean =>
  namesType(use) || (spelledAsDeclared(use) && isCallee(use));

export function handsConstructorName(use: NamedUse): boolean {
  let held: ts.Node = use.id;
  while (ts.isParenthesizedExpression(held.parent)) held = held.parent;
  const call = held.parent;
  return (
    spelledAsDeclared(use) &&
    ts.isCallExpression(call) &&
    call.arguments.some((argument) => argument === held)
  );
}
