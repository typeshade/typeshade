import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isStatement,
} from 'typescript/ast/is';
import type { Checker, Type } from 'typescript/sync';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection/erasing-operators.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { gpuShapeKeysOfType, gpuValueShape } from './gpu-shape.js';
import {
  TYPE_PARAMETER_SHAPE_PREFIX,
  brandedPropertiesOf,
  isScalarNumberType,
  scalarAdmittingTypeParameter,
  typeAsDeclared,
  isInsideGeneric,
  type NumericTypeParameter,
} from './numeric-type-parameter.js';
import { nodeAtPosition } from '../positions.js';
import { ruleCodeOf } from './rule-code.js';
import type { DiagnosticFilterContext } from './types.js';

export function isTypeParameterShape(shape: string | undefined): boolean {
  return shape !== undefined && shape.startsWith(TYPE_PARAMETER_SHAPE_PREFIX);
}

export function typeParameterWithin(
  context: DiagnosticFilterContext,
  checker: Checker,
  node: Node,
  shape: string,
): NumericTypeParameter | undefined {
  if (isExpression(node)) {
    const found = scalarAdmittingTypeParameter(checker, typeAsDeclared(checker, node));
    if (found?.shape === shape) return found;
  }
  return node.forEachChild((child) => typeParameterWithin(context, checker, child, shape));
}

function outermostArithmetic(node: Node): Node {
  let at = node;
  for (let next: Node | undefined = at.parent; next !== undefined; next = at.parent) {
    const climbs =
      isParenthesizedExpression(next) ||
      (isBinaryExpression(next) && ERASING_OPERATORS.get(next.operatorToken.kind) === 'shape') ||
      ((isPrefixUnaryExpression(next) || isPostfixUnaryExpression(next)) &&
        ERASING_UNARY_OPERATORS.has(next.operator));
    if (!climbs) break;
    at = next;
  }
  return at;
}

function statedTypeOfSlot(checker: Checker, value: Expression): Type | undefined {
  const parent = value.parent;
  if (!isCallExpression(parent) || !parent.arguments.includes(value)) {
    return checker.getContextualType(value);
  }
  const [signature, ...others] = checker.getTypeAtLocation(parent.expression).getCallSignatures();
  const parameter = signature?.getParameters()[parent.arguments.indexOf(value)];
  if (others.length > 0 || parameter === undefined) return undefined;
  return checker.getTypeOfSymbolAtLocation(parameter, parent);
}

export function isShapeOfSomeMember(
  checker: Checker,
  target: Type,
  parameter: NumericTypeParameter,
  location: Node,
): boolean {
  const wanted = gpuShapeKeysOfType(checker, target, location);
  return parameter.members.some((member) =>
    [...gpuShapeKeysOfType(checker, member, location)].some((key) => wanted.has(key)),
  );
}

export function flowsIntoForeignSlot(
  context: DiagnosticFilterContext,
  operation: Expression,
): boolean {
  const checker = context.checker;
  if (checker === undefined || !isInsideGeneric(operation)) return false;
  const top = outermostArithmetic(operation) as Expression;
  const shape = gpuValueShape(context, top);
  if (shape === undefined || !isTypeParameterShape(shape)) return false;
  const parameter = typeParameterWithin(context, checker, top, shape);
  const slot = statedTypeOfSlot(checker, top);
  if (parameter === undefined || slot === undefined || slot.isTypeParameter()) return false;
  if (isScalarNumberType(slot)) return !parameter.members.every(isScalarNumberType);
  return (
    brandedPropertiesOf(slot).length > 0 && !isShapeOfSomeMember(checker, slot, parameter, top)
  );
}

const OPERATOR_CODES: ReadonlySet<number> = new Set([2362, 2363, 2365]);

export function repeatsTypeParameterRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const checker = context.checker;
  const code = ruleCodeOf(context, diagnostic);
  if (checker === undefined || typeof code !== 'number' || !OPERATOR_CODES.has(code)) return false;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  while (node !== undefined && !isBinaryExpression(node)) node = node.parent;
  if (node === undefined) return false;
  if (!isTypeParameterShape(gpuValueShape(context, node))) return false;
  while (node !== undefined && !isStatement(node)) node = node.parent;
  if (node === undefined) return false;
  const start = node.getStart(context.sourceFile);
  const end = node.getEnd();
  return compilerErrors.some(
    (error) =>
      error.code === TS_CODES.TYPE_MISMATCH &&
      error.span.start < end &&
      error.span.start + error.span.length > start,
  );
}
