import { SyntaxKind } from 'typescript/ast';
import type {
  ConstructorDeclaration,
  Expression,
  Node,
  ParameterDeclaration,
} from 'typescript/ast';
import {
  isCallExpression,
  isExpressionStatement,
  isIdentifier,
  isSpreadElement,
} from 'typescript/ast/is';
import { mixinShown } from '../mixins.js';

function isHandedOn(argument: Expression | undefined, p: ParameterDeclaration): boolean {
  if (argument === undefined || p.initializer !== undefined) return false;
  if ((p.modifiers?.length ?? 0) > 0) return false;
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

function isGivenItsParameters({ parameters }: ConstructorDeclaration, over: Node): boolean {
  const givesAnother = (n: Node): boolean =>
    isCallExpression(n) && n.expression.kind === SyntaxKind.SuperKeyword
      ? n.arguments.length !== parameters.length && !n.arguments.some(isSpreadElement)
      : n.forEachChild(givesAnother) === true;
  return parameters.some((p) => p.dotDotDotToken !== undefined) || !givesAnother(over);
}

export function droppedConstructor(
  ctor: ConstructorDeclaration,
  over: Node,
  owner: string,
): string | undefined {
  if (ctor.body === undefined) return undefined;
  if (onlyCallsSuper(ctor) && isGivenItsParameters(ctor, over)) return undefined;
  const mixin = mixinShown(ctor.parent);
  return (
    `"${owner}" is built through the constructor of "${mixin}" and through one over it. Two ` +
    `constructors in one class and its mixins are not supported yet. Give the fields of ` +
    `"${mixin}" their values where they are declared, and remove its constructor.`
  );
}
