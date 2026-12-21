import type { CallExpression, Expression, Node, SignatureDeclaration } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrayTypeNode,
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
import { IndexKind, TypeFlags } from 'typescript/sync';
import type { Checker, Diagnostic, Signature, Symbol, Type } from 'typescript/sync';
import { isGpuBrandedType, isGpuExpression, hasGpuArithmetic } from './gpu-brand.js';
import type { DiagnosticFilterContext } from './types.js';
import { gpuShapeKeysOfType, gpuArithmeticShape, gpuValueShape } from './gpu-shape.js';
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
  if (isGpuBrandedType(target)) return fits(value, target);
  return isListOfFittingElements(context, checker, value, fits);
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

function isRestParameter(symbol: Symbol): boolean {
  const declaration = symbol.valueDeclaration?.resolve();
  return (
    declaration !== undefined &&
    isParameterDeclaration(declaration) &&
    declaration.dotDotDotToken !== undefined
  );
}

function parameterTypeOfSignature(
  checker: Checker,
  signature: Signature,
  index: number,
  location: Node,
): Type | undefined {
  const parameters = signature.getParameters();
  const last = parameters[parameters.length - 1];
  const symbol =
    parameters[index] ?? (last !== undefined && isRestParameter(last) ? last : undefined);
  if (symbol === undefined) return undefined;
  const type = checker.getTypeOfSymbolAtLocation(symbol, location);
  if (!isRestParameter(symbol)) return type;
  return checker.getIndexTypeOfType(type, IndexKind.Number) ?? type;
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

function inferredParameterOf(
  checker: Checker,
  position: ArgumentPosition,
  signature: Signature,
): Type | undefined {
  const declaration = signature.declaration?.resolve() as SignatureDeclaration | undefined;
  if (declaration === undefined) return undefined;
  const parameters = declaration.parameters;
  const last = parameters[parameters.length - 1];
  const parameter =
    parameters[position.index] ??
    (last !== undefined && last.dotDotDotToken !== undefined ? last : undefined);
  if (parameter === undefined) return undefined;
  const declared = parameter.type;
  if (declared === undefined) return undefined;
  const node =
    parameter.dotDotDotToken !== undefined && isArrayTypeNode(declared)
      ? declared.elementType
      : declared;
  const type = checker.getTypeAtLocation(node);
  return (type.flags & TypeFlags.TypeParameter) !== 0 ? type : undefined;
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

const SCALAR_SHAPE = 'scalar';

function overloadFitsRestoredShapes(
  context: DiagnosticFilterContext,
  checker: Checker,
  call: CallExpression,
  overload: Signature,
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
    const shape = gpuValueShape(context, argument) ?? SCALAR_SHAPE;
    const position: ArgumentPosition = { call, index, argument };
    const inferred = inferredParameterOf(checker, position, overload);
    if (inferred !== undefined) {
      if ((settled.get(inferred) ?? shape) !== shape) return false;
      settled.set(inferred, shape);
      continue;
    }
    const declared = gpuShapeKeysOfType(checker, parameter, call);
    if (shape === SCALAR_SHAPE ? declared.size !== 0 : !declared.has(shape)) return false;
  }
  return true;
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
  if (!call.arguments.some((argument) => hasGpuArithmetic(context, argument))) return false;
  return checker
    .getTypeAtLocation(call.expression)
    .getCallSignatures()
    .some((overload) => overloadFitsRestoredShapes(context, checker, call, overload));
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
