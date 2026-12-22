import ts from 'typescript';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection.js';
import { GPU_BRAND_TAG_NAMES } from './gpu-tables.js';
import type { DiagnosticFilterContext } from './types.js';
import { unparenthesized } from './unparenthesized.js';

// Why: TypeScript escapes a unique-symbol key as `__@tag@id`, and the id moves with its version.
export const UNIQUE_SYMBOL_PROPERTY = /^__@(.+)@\d+$/;

interface ErasedName {
  readonly operation: ts.Expression;
  readonly expanding: ReadonlySet<ts.Node>;
}

export function erasedNameOf(
  context: DiagnosticFilterContext,
  name: ts.Identifier,
  expanding: ReadonlySet<ts.Node>,
): ErasedName | undefined {
  const declaration = context.checker?.getSymbolAtLocation(name)?.valueDeclaration;
  if (
    declaration === undefined ||
    !ts.isVariableDeclaration(declaration) ||
    declaration.type !== undefined ||
    declaration.initializer === undefined ||
    declaration.getSourceFile() !== context.sourceFile ||
    expanding.has(declaration)
  ) {
    return undefined;
  }
  const operation = unparenthesized(declaration.initializer);
  const erasing =
    (ts.isBinaryExpression(operation) && ERASING_OPERATORS.has(operation.operatorToken.kind)) ||
    ((ts.isPrefixUnaryExpression(operation) || ts.isPostfixUnaryExpression(operation)) &&
      ERASING_UNARY_OPERATORS.has(operation.operator));
  return erasing ? { operation, expanding: new Set([...expanding, declaration]) } : undefined;
}

export function gpuShapeKeysOfType(
  checker: ts.TypeChecker,
  type: ts.Type,
  location: ts.Node,
): ReadonlySet<string> {
  const keys = new Set<string>();
  const collect = (candidate: ts.Type): void => {
    if (candidate.isUnion()) {
      for (const constituent of candidate.types) collect(constituent);
      return;
    }
    for (const property of candidate.getProperties()) {
      const tag = UNIQUE_SYMBOL_PROPERTY.exec(property.getName())?.[1];
      if (tag === undefined || !GPU_BRAND_TAG_NAMES.has(tag)) continue;
      const brand = checker.getTypeOfSymbolAtLocation(property, location);
      keys.add(`${tag}:${checker.typeToString(brand)}`);
    }
  };
  collect(type);
  return keys;
}

function gpuShapeOfExpression(
  context: DiagnosticFilterContext,
  expression: ts.Expression,
): string | undefined {
  const checker = context.checker;
  if (checker === undefined) return undefined;
  const keys = gpuShapeKeysOfType(checker, checker.getTypeAtLocation(expression), expression);
  return keys.size === 1 ? [...keys][0] : undefined;
}

export const MATRIX_SHAPE_PREFIX = 'matTag:';

function gpuOperationShape(
  left: string | undefined,
  right: string | undefined,
): string | undefined {
  if (left === undefined || right === undefined) return left ?? right;
  if (left.startsWith(MATRIX_SHAPE_PREFIX) && !right.startsWith(MATRIX_SHAPE_PREFIX)) return right;
  return left;
}

const VECTOR_SHAPE = /^(?:vecTag:readonly \["(\w+)", (\d)\]|vec64Tag:(\d))$/;

export function vectorOfShape(shape: string): { elem: string; width: string } | undefined {
  const match = VECTOR_SHAPE.exec(shape);
  if (match === null) return undefined;
  const [, elem = 'f64', width = match[3]!] = match;
  return { elem, width };
}

const MATRIX_SHAPE = /^matTag:readonly \["(\w+)", (\d), (\d)\]$/;

export function matrixOfShape(
  shape: string,
): { elem: string; cols: string; rows: string } | undefined {
  const match = MATRIX_SHAPE.exec(shape);
  if (match === null) return undefined;
  const [, elem = '', cols = '', rows = ''] = match;
  return { elem, cols, rows };
}

function comparisonShape(shape: string): string | undefined {
  const n = vectorOfShape(shape)?.width;
  return n === undefined ? undefined : `vecTag:readonly ["bool", ${n}]`;
}

export function gpuArithmeticShape(
  context: DiagnosticFilterContext,
  node: ts.Node,
  expanding: ReadonlySet<ts.Node> = new Set(),
): string | undefined {
  if (ts.isIdentifier(node)) {
    const erased = erasedNameOf(context, node, expanding);
    return erased === undefined
      ? undefined
      : gpuValueShape(context, erased.operation, erased.expanding);
  }
  if (ts.isBinaryExpression(node)) {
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
    (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
    ERASING_UNARY_OPERATORS.has(node.operator)
  ) {
    return gpuValueShape(context, node.operand, expanding);
  }
  return ts.forEachChild(node, (child) => gpuArithmeticShape(context, child, expanding));
}

export function gpuValueShape(
  context: DiagnosticFilterContext,
  expression: ts.Expression,
  expanding: ReadonlySet<ts.Node> = new Set(),
): string | undefined {
  return (
    gpuShapeOfExpression(context, expression) ?? gpuArithmeticShape(context, expression, expanding)
  );
}

export function hasOneGpuShape(
  context: DiagnosticFilterContext,
  left: ts.Expression,
  right: ts.Expression,
): boolean {
  const shape = gpuValueShape(context, left);
  return shape !== undefined && shape === gpuValueShape(context, right);
}
