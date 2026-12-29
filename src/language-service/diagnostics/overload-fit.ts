import type { CallExpression, Expression, Node } from 'typescript/ast';
import type { Checker, Diagnostic, Signature, Type } from 'typescript/sync';
import { gpuShapeKeysOfType, gpuValueShape } from './gpu-shape.js';
import { isScalarNumberType, membersOf } from './numeric-type-parameter.js';
import { isTypeParameterShape, typeParameterWithin } from './type-parameter-arithmetic.js';
import { argumentAt, calleeCallAt, type ArgumentPosition } from './call-sites.js';
import {
  inferredParameterOf,
  isRestParameter,
  parameterTypeOfSignature,
} from './signature-parameters.js';
import { spanOfCheckerDiagnostic } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

export const SCALAR_SHAPE = 'scalar';

function constraintTakes(
  checker: Checker,
  parameter: Type,
  shape: string,
  location: Node,
): boolean {
  const constraint = checker.getBaseConstraintOfType(parameter);
  if (constraint === undefined) return true;
  return shape === SCALAR_SHAPE
    ? membersOf(constraint).some(isScalarNumberType)
    : gpuShapeKeysOfType(checker, constraint, location).has(shape);
}

export function overloadFitsRestoredShapes(
  checker: Checker,
  call: CallExpression,
  overload: Signature,
  shapeOf: (argument: Expression) => string,
): boolean {
  const parameters = overload.getParameters();
  const last = parameters[parameters.length - 1];
  const rest = last !== undefined && isRestParameter(last);
  if (
    rest
      ? call.arguments.length < parameters.length - 1
      : parameters.length !== call.arguments.length
  ) {
    return false;
  }
  const settled = new Map<Type, string>();
  for (let index = 0; index < call.arguments.length; index++) {
    const argument = call.arguments[index]!;
    const parameter = parameterTypeOfSignature(checker, overload, index, call);
    if (parameter === undefined) return false;
    const shape = shapeOf(argument);
    const position: ArgumentPosition = { call, index, argument };
    const inferred = inferredParameterOf(checker, position, overload);
    if (inferred !== undefined) {
      if (!constraintTakes(checker, inferred, shape, call)) return false;
      if ((settled.get(inferred) ?? shape) !== shape) return false;
      settled.set(inferred, shape);
      continue;
    }
    const declared = gpuShapeKeysOfType(checker, parameter, call);
    if (shape === SCALAR_SHAPE ? declared.size !== 0 : !declared.has(shape)) return false;
  }
  return true;
}

export function givesShape(
  checker: Checker,
  overload: Signature,
  shape: string,
  location: Node,
): boolean {
  const result = checker.getReturnTypeOfSignature(overload);
  if (result === undefined) return false;
  if (result.isTypeParameter()) return true;
  const keys = gpuShapeKeysOfType(checker, result, location);
  return shape === SCALAR_SHAPE ? keys.size === 0 : keys.has(shape);
}

export function takesEveryMember(
  context: DiagnosticFilterContext,
  checker: Checker,
  call: CallExpression,
  accepts: (overload: Signature, member: string) => boolean = () => true,
): string | undefined {
  const shapeOf = (argument: Expression): string =>
    gpuValueShape(context, argument) ?? SCALAR_SHAPE;
  const [shape, ...others] = new Set(call.arguments.map(shapeOf).filter(isTypeParameterShape));
  if (shape === undefined || others.length > 0) return undefined;
  const parameter = typeParameterWithin(context, checker, call, shape);
  if (parameter === undefined) return undefined;
  const overloads = checker.getTypeAtLocation(call.expression).getCallSignatures();
  const every = parameter.members.every((member) => {
    const [vector] = gpuShapeKeysOfType(checker, member, call);
    const actual = vector ?? SCALAR_SHAPE;
    const substituted = (argument: Expression): string => {
      const own = shapeOf(argument);
      return own === shape ? actual : own;
    };
    return overloads.some(
      (overload) =>
        overloadFitsRestoredShapes(checker, call, overload, substituted) &&
        accepts(overload, actual),
    );
  });
  return every ? shape : undefined;
}

export function isTypeParameterCall(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const position = argumentAt(context, spanOfCheckerDiagnostic(diagnostic));
  const call = position?.call ?? calleeCallAt(context, spanOfCheckerDiagnostic(diagnostic));
  return call !== undefined && takesEveryMember(context, checker, call) !== undefined;
}
