import type { Expression, Node } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isCallExpression,
  isConstructorDeclaration,
  isExpression,
  isFunctionDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isParameterDeclaration,
  isParenthesizedExpression,
  isSourceFile,
} from 'typescript/ast/is';
import type { Checker, Diagnostic, Signature, Type } from 'typescript/sync';
import { isGpuBrandedType, isGpuExpression, hasGpuArithmetic } from './gpu-brand.js';
import type { DiagnosticFilterContext } from './types.js';
import { gpuShapeKeysOfType, gpuArithmeticShape, gpuValueShape } from './gpu-shape.js';
import { isInsideGeneric, scalarAdmittingTypeParameter } from './numeric-type-parameter.js';
import {
  isShapeOfSomeMember,
  isTypeParameterShape,
  typeParameterWithin,
} from './type-parameter-arithmetic.js';
import {
  SCALAR_SHAPE,
  givesShape,
  overloadFitsRestoredShapes,
  takesEveryMember,
} from './overload-fit.js';
import { inferredParameterOf, parameterTypeOfSignature } from './signature-parameters.js';
import {
  assignedExpressionAt,
  unwrapped,
  argumentAt,
  calleeCallAt,
  occupiesSpan,
  type ArgumentPosition,
} from './call-sites.js';
import { nodeAtPosition } from '../positions.js';
import { spanOfCheckerDiagnostic } from './spans.js';

function isDefaultOfUncheckedFunction(value: Expression): boolean {
  let at: Node = value;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const parameter = at.parent;
  if (!isParameterDeclaration(parameter) || parameter.initializer !== at) return false;
  const owner = parameter.parent;
  if (isMethodDeclaration(owner) || isConstructorDeclaration(owner)) return false;
  return !(
    isFunctionDeclaration(owner) &&
    (isSourceFile(owner.parent) || isModuleBlock(owner.parent))
  );
}

function hasShapeOf(
  context: DiagnosticFilterContext,
  checker: Checker,
  value: Expression,
  target: Type,
): boolean {
  const stated = gpuShapeKeysOfType(checker, target, value);
  const shape = gpuValueShape(context, value);
  return shape !== undefined && stated.size === 1 && stated.has(shape);
}

export function isGpuArithmeticAssignment(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const value = assignedExpressionAt(context, spanOfCheckerDiagnostic(diagnostic));
  if (value === undefined) return false;
  const target = checker.getContextualType(value);
  if (target === undefined) return false;
  const fits = isDefaultOfUncheckedFunction(value)
    ? (element: Expression, type: Type) => hasShapeOf(context, checker, element, type)
    : (element: Expression) => isGpuValue(context, element);
  const parameter = scalarAdmittingTypeParameter(checker, target);
  if (parameter !== undefined) {
    const call = unwrapped(value);
    if (isCallExpression(call)) {
      const gives = (overload: Signature, member: string): boolean =>
        givesShape(checker, overload, member, call);
      return takesEveryMember(context, checker, call, gives) === parameter.shape;
    }
    return hasGpuArithmetic(context, value) && gpuValueShape(context, value) === parameter.shape;
  }
  if (isGpuBrandedType(target)) {
    return fits(value, target) && !isForeignToTypeParameter(context, checker, value, target);
  }
  return isListOfFittingElements(context, checker, value, fits);
}

function isForeignToTypeParameter(
  context: DiagnosticFilterContext,
  checker: Checker,
  value: Expression,
  target: Type,
): boolean {
  if (!isInsideGeneric(value)) return false;
  const shape = gpuValueShape(context, value);
  if (shape === undefined || !isTypeParameterShape(shape)) return false;
  const parameter = typeParameterWithin(context, checker, value, shape);
  return parameter !== undefined && !isShapeOfSomeMember(checker, target, parameter, value);
}

function isListOfFittingElements(
  context: DiagnosticFilterContext,
  checker: Checker,
  value: Expression,
  fits: (element: Expression, type: Type) => boolean,
): boolean {
  const list = unwrapped(value);
  return (
    isArrayLiteralExpression(list) &&
    list.elements.some((element) => hasGpuArithmetic(context, element)) &&
    list.elements.every((element) => {
      const elementTarget = checker.getContextualType(element);
      return (
        elementTarget !== undefined &&
        isGpuBrandedType(elementTarget) &&
        fits(element, elementTarget)
      );
    })
  );
}

function isGpuValue(context: DiagnosticFilterContext, value: Expression): boolean {
  return isGpuExpression(context, value) || hasGpuArithmetic(context, value);
}

function parameterTypesAt(
  checker: Checker,
  position: ArgumentPosition,
  resolved: Signature | undefined,
): Type[] {
  const { call, index } = position;
  const types: Type[] = [];
  if (resolved !== undefined) {
    const type = parameterTypeOfSignature(checker, resolved, index, call);
    if (type !== undefined) types.push(type);
  }
  const overloads = checker.getTypeAtLocation(call.expression).getCallSignatures();
  if (overloads.length > 1 && (resolved === undefined || !overloads.includes(resolved))) {
    for (const overload of overloads) {
      const type = parameterTypeOfSignature(checker, overload, index, call);
      if (type !== undefined) types.push(type);
    }
  }
  return types;
}

function isInferredParameter(
  checker: Checker,
  position: ArgumentPosition,
  signature: Signature,
): boolean {
  return inferredParameterOf(checker, position, signature) !== undefined;
}

function parameterShapesAt(
  checker: Checker,
  position: ArgumentPosition,
  resolved: Signature | undefined,
): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const type of parameterTypesAt(checker, position, resolved)) {
    for (const key of gpuShapeKeysOfType(checker, type, position.call)) keys.add(key);
  }
  return keys;
}

function otherArgumentsFit(
  context: DiagnosticFilterContext,
  checker: Checker,
  position: ArgumentPosition,
  resolved: Signature | undefined,
  shape: string,
): boolean {
  const settled = new Map<Type, string>();
  const own = resolved === undefined ? undefined : inferredParameterOf(checker, position, resolved);
  if (own !== undefined) settled.set(own, shape);
  return position.call.arguments.every((argument, index) => {
    if (index === position.index) return true;
    const other = gpuValueShape(context, argument);
    if (other === undefined) return true;
    const at: ArgumentPosition = { call: position.call, index, argument };
    const parameter =
      resolved === undefined ? undefined : inferredParameterOf(checker, at, resolved);
    if (parameter !== undefined) {
      const expected = settled.get(parameter) ?? other;
      settled.set(parameter, expected);
      return other === expected;
    }
    const declared = parameterShapesAt(checker, at, resolved);
    return declared.size === 0 || declared.has(other);
  });
}

export function isGpuArithmeticArgument(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const position = argumentAt(context, spanOfCheckerDiagnostic(diagnostic));
  if (position === undefined) return false;
  const resolved = checker.getResolvedSignature(position.call);
  if (
    isListOfFittingElements(context, checker, position.argument, (element, type) =>
      hasShapeOf(context, checker, element, type),
    )
  ) {
    return otherArgumentsFit(context, checker, position, resolved, '');
  }
  const shape = gpuValueShape(context, position.argument);
  if (shape === undefined) return false;
  if (
    hasGpuArithmetic(context, position.argument) &&
    parameterShapesAt(checker, position, resolved).has(shape)
  ) {
    return otherArgumentsFit(context, checker, position, resolved, shape);
  }
  if (!isGpuExpression(context, position.argument)) return false;
  if (resolved === undefined || !isInferredParameter(checker, position, resolved)) return false;
  const poisoned = position.call.arguments.some(
    (argument, index) =>
      index !== position.index &&
      hasGpuArithmetic(context, argument) &&
      gpuArithmeticShape(context, argument) === shape,
  );
  return poisoned && otherArgumentsFit(context, checker, position, resolved, shape);
}

export function isGpuArithmeticOverloadCall(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const position = argumentAt(context, spanOfCheckerDiagnostic(diagnostic));
  const call = position?.call ?? calleeCallAt(context, spanOfCheckerDiagnostic(diagnostic));
  if (call === undefined) return false;
  const shapeOf = (argument: Expression): string =>
    gpuValueShape(context, argument) ?? SCALAR_SHAPE;
  if (call.arguments.some((argument) => isTypeParameterShape(shapeOf(argument)))) return false;
  if (!call.arguments.some((argument) => hasGpuArithmetic(context, argument))) return false;
  return checker
    .getTypeAtLocation(call.expression)
    .getCallSignatures()
    .some((overload) => overloadFitsRestoredShapes(checker, call, overload, shapeOf));
}

function isCallArgument(list: Expression): boolean {
  let held: Node = list;
  while (isParenthesizedExpression(held.parent)) held = held.parent;
  return isCallExpression(held.parent) && held.parent.arguments.includes(held as Expression);
}

function listElementAt(
  diagnostic: Diagnostic,
  context: DiagnosticFilterContext,
): Expression | undefined {
  const { start, length } = spanOfCheckerDiagnostic(diagnostic);
  const end = start + length;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, start);
  while (node !== undefined) {
    const parent: Node | undefined = node.parent;
    if (isExpression(node) && occupiesSpan(node, start, end) && parent !== undefined) {
      if (isArrayLiteralExpression(parent)) return isCallArgument(parent) ? node : undefined;
    }
    node = parent;
  }
  return undefined;
}

export function isGpuArithmeticListElement(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  const element = checker === undefined ? undefined : listElementAt(diagnostic, context);
  if (checker === undefined || element === undefined || !hasGpuArithmetic(context, element)) {
    return false;
  }
  const target = checker.getContextualType(element);
  return (
    target !== undefined &&
    isGpuBrandedType(target) &&
    hasShapeOf(context, checker, element, target)
  );
}
