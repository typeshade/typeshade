import { SyntaxKind } from 'typescript/ast';
import type { ConstructorDeclaration, Expression, ParameterDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isExpressionStatement,
  isIdentifier,
  isSpreadElement,
} from 'typescript/ast/is';
import { mixinShown } from '../mixins.js';

function isHandedOn(argument: Expression | undefined, p: ParameterDeclaration): boolean {
  if (argument === undefined || (p.modifiers?.length ?? 0) > 0) return false;
  const isRest = p.dotDotDotToken !== undefined;
  if (isSpreadElement(argument) !== isRest) return false;
  const name = isSpreadElement(argument) ? argument.expression : argument;
  return isIdentifier(name) && isIdentifier(p.name) && name.text === p.name.text;
}

function onlyCallsSuper({ body, parameters }: ConstructorDeclaration): boolean {
  const [only, another] = body?.statements ?? [];
  if (only === undefined || another !== undefined || !isExpressionStatement(only)) return false;
  const call = only.expression;
  return (
    isCallExpression(call) &&
    call.expression.kind === SyntaxKind.SuperKeyword &&
    call.arguments.length === parameters.length &&
    parameters.every((p, i) => isHandedOn(call.arguments[i], p))
  );
}

export function droppedConstructor(
  ctor: ConstructorDeclaration,
  owner: string,
): string | undefined {
  if (ctor.body === undefined || onlyCallsSuper(ctor)) return undefined;
  const mixin = mixinShown(ctor.parent);
  return (
    `"${owner}" is built through the constructor of "${mixin}" and through one over it. Two ` +
    `constructors in one class and its mixins are not supported yet. Give the fields of ` +
    `"${mixin}" their values where they are declared, and remove its constructor.`
  );
}
