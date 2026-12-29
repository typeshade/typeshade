import type { Expression, Identifier, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isUnionType, TypeFlags } from 'typescript/sync';
import type { Checker, Type } from 'typescript/sync';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection/erasing-operators.js';
import {
  TYPE_PARAMETER_SHAPE_PREFIX,
  UNIQUE_SYMBOL_PROPERTY,
  brandedPropertiesOf,
  scalarAdmittingTypeParameter,
  typeAsDeclared,
} from './numeric-type-parameter.js';
import type { DiagnosticFilterContext } from './types.js';
import { unparenthesized } from './unparenthesized.js';

interface ErasedName {
  readonly operation: Expression;
  readonly expanding: ReadonlySet<Node>;
}

export function erasedNameOf(
  context: DiagnosticFilterContext,
  name: Identifier,
  expanding: ReadonlySet<Node>,
): ErasedName | undefined {
  const declaration = context.checker?.getSymbolAtLocation(name)?.valueDeclaration?.resolve();
  if (
    declaration === undefined ||
    !isVariableDeclaration(declaration) ||
    declaration.type !== undefined ||
    declaration.initializer === undefined ||
    declaration.getSourceFile().fileName !== context.sourceFile.fileName ||
    expanding.has(declaration)
  ) {
    return undefined;
  }
  const operation = unparenthesized(declaration.initializer);
  const erasing =
    (isBinaryExpression(operation) && ERASING_OPERATORS.has(operation.operatorToken.kind)) ||
    ((isPrefixUnaryExpression(operation) || isPostfixUnaryExpression(operation)) &&
      ERASING_UNARY_OPERATORS.has(operation.operator));
  return erasing ? { operation, expanding: new Set([...expanding, declaration]) } : undefined;
}

export function gpuShapeKeysOfType(
  checker: Checker,
  type: Type,
  location: Node,
): ReadonlySet<string> {
  const keys = new Set<string>();
  const collect = (candidate: Type): void => {
    if (isUnionType(candidate)) {
      for (const constituent of candidate.getTypes()) collect(constituent);
      return;
    }
    const bound =
      (candidate.flags & TypeFlags.Conditional) !== 0
        ? checker.getBaseConstraintOfType(candidate)
        : undefined;
    if (bound !== undefined) {
      collect(bound);
      return;
    }
    const parameter = scalarAdmittingTypeParameter(checker, candidate);
    if (parameter !== undefined) {
      keys.add(parameter.shape);
      return;
    }
    for (const property of brandedPropertiesOf(candidate)) {
      const tag = UNIQUE_SYMBOL_PROPERTY.exec(property.name)![1];
      const brand = checker.getTypeOfSymbolAtLocation(property, location);
      keys.add(`${tag}:${checker.typeToString(brand)}`);
    }
  };
  collect(type);
  return keys;
}

function gpuShapeOfExpression(
  context: DiagnosticFilterContext,
  expression: Expression,
): string | undefined {
  const checker = context.checker;
  if (checker === undefined) return undefined;
  const keys = gpuShapeKeysOfType(checker, typeAsDeclared(checker, expression), expression);
  return keys.size === 1 ? [...keys][0] : undefined;
}

export const MATRIX_SHAPE_PREFIX = 'matTag:';

function gpuOperationShape(
  left: string | undefined,
  right: string | undefined,
): string | undefined {
  if (left === undefined || right === undefined) return left ?? right;
  const leftIsParameter = left.startsWith(TYPE_PARAMETER_SHAPE_PREFIX);
  const rightIsParameter = right.startsWith(TYPE_PARAMETER_SHAPE_PREFIX);
  if (leftIsParameter && rightIsParameter) return left === right ? left : undefined;
  if (leftIsParameter || rightIsParameter) return leftIsParameter ? right : left;
  if (left.startsWith(MATRIX_SHAPE_PREFIX) && !right.startsWith(MATRIX_SHAPE_PREFIX)) return right;
  return left;
}

const VECTOR_SHAPE = /^vecTag:readonly \["(\w+)", (\d)\]$/;

export function vectorOfShape(shape: string): { elem: string; width: number } | undefined {
  const match = VECTOR_SHAPE.exec(shape);
  return match === null ? undefined : { elem: match[1]!, width: Number(match[2]) };
}

function comparisonShape(shape: string): string | undefined {
  const n = vectorOfShape(shape)?.width;
  return n === undefined ? undefined : `vecTag:readonly ["bool", ${n}]`;
}

export function gpuArithmeticShape(
  context: DiagnosticFilterContext,
  node: Node,
  expanding: ReadonlySet<Node> = new Set(),
): string | undefined {
  if (isIdentifier(node)) {
    const erased = erasedNameOf(context, node, expanding);
    return erased === undefined
      ? undefined
      : gpuValueShape(context, erased.operation, erased.expanding);
  }
  if (isBinaryExpression(node)) {
    const result = ERASING_OPERATORS.get(node.operatorToken.kind);
    if (result !== undefined) {
      const shape = gpuOperationShape(
        gpuValueShape(context, node.left, expanding),
        gpuValueShape(context, node.right, expanding),
      );
      return shape !== undefined && result === 'bool' ? comparisonShape(shape) : shape;
    }
  }
  if (
    (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    ERASING_UNARY_OPERATORS.has(node.operator)
  ) {
    return gpuValueShape(context, node.operand, expanding);
  }
  return node.forEachChild((child) => gpuArithmeticShape(context, child, expanding));
}

export function gpuValueShape(
  context: DiagnosticFilterContext,
  expression: Expression,
  expanding: ReadonlySet<Node> = new Set(),
): string | undefined {
  return (
    gpuShapeOfExpression(context, expression) ?? gpuArithmeticShape(context, expression, expanding)
  );
}

export function hasOneGpuShape(
  context: DiagnosticFilterContext,
  left: Expression,
  right: Expression,
): boolean {
  const shape = gpuValueShape(context, left);
  return shape !== undefined && shape === gpuValueShape(context, right);
}
