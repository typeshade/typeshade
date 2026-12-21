import { ts } from '../../compiler/ts/api/index.js';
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

function isDefaultOfUncheckedFunction(value: ts.Expression): boolean {
  let at: ts.Node = value;
  while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const parameter = at.parent;
  if (!ts.isParameter(parameter) || parameter.initializer !== at) return false;
  const owner = parameter.parent;
  if (ts.isMethodDeclaration(owner) || ts.isConstructorDeclaration(owner)) return false;
  return !(
    ts.isFunctionDeclaration(owner) &&
    (ts.isSourceFile(owner.parent) || ts.isModuleBlock(owner.parent))
  );
}

function hasShapeOf(
  context: DiagnosticFilterContext,
  checker: ts.TypeChecker,
  value: ts.Expression,
  target: ts.Type,
): boolean {
  const stated = gpuShapeKeysOfType(checker, target, value);
  const shape = gpuValueShape(context, value);
  return shape !== undefined && stated.size === 1 && stated.has(shape);
}

export function isGpuArithmeticAssignment(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const value = assignedExpressionAt(context, diagnostic);
  if (value === undefined) return false;
  const target = checker.getContextualType(value);
  if (target === undefined) return false;
  const fits = isDefaultOfUncheckedFunction(value)
    ? (element: ts.Expression, type: ts.Type) => hasShapeOf(context, checker, element, type)
    : (element: ts.Expression) => isGpuValue(context, element);
  if (isGpuBrandedType(target)) return fits(value, target);
  return isListOfFittingElements(context, checker, value, fits);
}

function isListOfFittingElements(
  context: DiagnosticFilterContext,
  checker: ts.TypeChecker,
  value: ts.Expression,
  fits: (element: ts.Expression, type: ts.Type) => boolean,
): boolean {
  const list = unwrapped(value);
  return (
    ts.isArrayLiteralExpression(list) &&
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

function isGpuValue(context: DiagnosticFilterContext, value: ts.Expression): boolean {
  return isGpuExpression(context, value) || hasGpuArithmetic(context, value);
}

function isRestParameter(symbol: ts.Symbol): boolean {
  const declaration = symbol.valueDeclaration;
  return (
    declaration !== undefined &&
    ts.isParameter(declaration) &&
    declaration.dotDotDotToken !== undefined
  );
}

function parameterTypeOfSignature(
  checker: ts.TypeChecker,
  signature: ts.Signature,
  index: number,
  location: ts.Node,
): ts.Type | undefined {
  const parameters = signature.getParameters();
  const last = parameters[parameters.length - 1];
  const symbol =
    parameters[index] ?? (last !== undefined && isRestParameter(last) ? last : undefined);
  if (symbol === undefined) return undefined;
  const type = checker.getTypeOfSymbolAtLocation(symbol, location);
  if (!isRestParameter(symbol)) return type;
  return checker.getIndexTypeOfType(type, ts.IndexKind.Number) ?? type;
}

function parameterTypesAt(
  checker: ts.TypeChecker,
  position: ArgumentPosition,
  resolved: ts.Signature | undefined,
): ts.Type[] {
  const { call, index } = position;
  const types: ts.Type[] = [];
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
  checker: ts.TypeChecker,
  position: ArgumentPosition,
  signature: ts.Signature,
): ts.Type | undefined {
  const declaration = signature.getDeclaration() as ts.SignatureDeclaration | undefined;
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
    parameter.dotDotDotToken !== undefined && ts.isArrayTypeNode(declared)
      ? declared.elementType
      : declared;
  const type = checker.getTypeAtLocation(node);
  return (type.flags & ts.TypeFlags.TypeParameter) !== 0 ? type : undefined;
}

function isInferredParameter(
  checker: ts.TypeChecker,
  position: ArgumentPosition,
  signature: ts.Signature,
): boolean {
  return inferredParameterOf(checker, position, signature) !== undefined;
}

function parameterShapesAt(
  checker: ts.TypeChecker,
  position: ArgumentPosition,
  resolved: ts.Signature | undefined,
): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const type of parameterTypesAt(checker, position, resolved)) {
    for (const key of gpuShapeKeysOfType(checker, type, position.call)) keys.add(key);
  }
  return keys;
}

function otherArgumentsFit(
  context: DiagnosticFilterContext,
  checker: ts.TypeChecker,
  position: ArgumentPosition,
  resolved: ts.Signature | undefined,
  shape: string,
): boolean {
  const settled = new Map<ts.Type, string>();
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
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const position = argumentAt(context, diagnostic);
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
  checker: ts.TypeChecker,
  call: ts.CallExpression,
  overload: ts.Signature,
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
  const settled = new Map<ts.Type, string>();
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
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const position = argumentAt(context, diagnostic);
  const call = position?.call ?? calleeCallAt(context, diagnostic);
  if (call === undefined) return false;
  if (!call.arguments.some((argument) => hasGpuArithmetic(context, argument))) return false;
  return checker
    .getTypeAtLocation(call.expression)
    .getCallSignatures()
    .some((overload) => overloadFitsRestoredShapes(context, checker, call, overload));
}

function isCallArgument(list: ts.Expression): boolean {
  let held: ts.Node = list;
  while (ts.isParenthesizedExpression(held.parent)) held = held.parent;
  return ts.isCallExpression(held.parent) && held.parent.arguments.includes(held as ts.Expression);
}

function listElementAt(
  diagnostic: ts.Diagnostic,
  context: DiagnosticFilterContext,
): ts.Expression | undefined {
  const start = diagnostic.start ?? 0;
  const end = start + (diagnostic.length ?? 0);
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, start);
  while (node !== undefined) {
    const parent: ts.Node | undefined = node.parent;
    if (ts.isExpression(node) && occupiesSpan(node, start, end) && parent !== undefined) {
      if (ts.isArrayLiteralExpression(parent)) return isCallArgument(parent) ? node : undefined;
    }
    node = parent;
  }
  return undefined;
}

export function isGpuArithmeticListElement(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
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
