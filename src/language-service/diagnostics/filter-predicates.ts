import { SyntaxKind } from 'typescript/ast';
import type {
  Decorator,
  Expression,
  FunctionDeclaration,
  Node,
  ObjectLiteralExpression,
} from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isDecorator,
  isExpressionStatement,
  isForStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isFunctionLikeDeclaration,
  isIdentifier,
  isModuleBlock,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isSourceFile,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { isUnionType, SymbolFlags, TypeFlags } from 'typescript/sync';
import type { Checker, Diagnostic } from 'typescript/sync';
import { isImplicitParameter } from '../../compiler/ts/implicit-parameters.js';
import { isRemovedCall } from '../../compiler/ts/removed-names.js';
import { QUALIFIER_DECORATORS } from '../../compiler/ts/decorated-form.js';
import { nodeAtPosition } from '../positions.js';
import { spanOfCheckerDiagnostic } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';
import { isLostBrandObject } from './erased-value.js';
import { argumentAt, assignedExpressionAt, unwrapped } from './call-sites.js';
import { MISSING_MEMBERS_CODES } from './rule-code.js';

function isTopLevelFunctionDeclaration(node: Node): node is FunctionDeclaration {
  return (
    isFunctionDeclaration(node) &&
    node.parent !== undefined &&
    (isSourceFile(node.parent) || isModuleBlock(node.parent))
  );
}

function decoratorAt(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): Decorator | undefined {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.pos);
  while (node !== undefined && !isDecorator(node)) node = node.parent;
  return node;
}

const FUNCTION_ATTRIBUTES: ReadonlySet<string> = new Set([
  'vertex',
  'fragment',
  'compute',
  'workgroup_size',
]);

export function isAttributeOnTopLevelFunction(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const node = decoratorAt(context, diagnostic);
  if (node === undefined || !isTopLevelFunctionDeclaration(node.parent)) return false;
  let e: Expression = node.expression;
  if (isCallExpression(e)) e = e.expression;
  return isIdentifier(e) && FUNCTION_ATTRIBUTES.has(e.text);
}

export function isDecoratorOnTopLevelFunctionParameter(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const decorated = decoratorAt(context, diagnostic)?.parent;
  return (
    decorated !== undefined &&
    isParameterDeclaration(decorated) &&
    decorated.parent !== undefined &&
    isTopLevelFunctionDeclaration(decorated.parent)
  );
}

export function isQualifierOnModuleFunction(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.pos);
  while (node !== undefined && !isDecorator(node)) node = node.parent;
  if (node === undefined || !isIdentifier(node.expression)) return false;
  if (!QUALIFIER_DECORATORS.has(node.expression.text)) return false;
  const parameter = node.parent;
  return (
    parameter !== undefined &&
    isParameterDeclaration(parameter) &&
    parameter.parent !== undefined &&
    isTopLevelFunctionDeclaration(parameter.parent)
  );
}

export function isArraySizeValueTypeArgument(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.pos);
  while (node !== undefined && !isIdentifier(node)) node = node.parent;
  if (node === undefined || !isTypeReferenceNode(node.parent) || node.parent.typeName !== node) {
    return false;
  }
  const arrayType = node.parent.parent;
  return (
    isTypeReferenceNode(arrayType) &&
    isIdentifier(arrayType.typeName) &&
    arrayType.typeName.text === 'array' &&
    arrayType.typeArguments?.[1] === node.parent
  );
}

function literalLacksOnlyMethods(
  checker: Checker,
  value: Expression,
): ObjectLiteralExpression | undefined {
  const literal = unwrapped(value);
  if (!isObjectLiteralExpression(literal)) return undefined;
  const target = checker.getContextualType(literal);
  if (target === undefined) return undefined;
  const given = new Set(
    checker.getPropertiesOfType(checker.getTypeAtLocation(literal)).map((p) => p.name),
  );
  const missing = checker
    .getPropertiesOfType(target)
    .filter((p) => !given.has(p.name) && (p.flags & SymbolFlags.Optional) === 0);
  return missing.length > 0 &&
    missing.every((p) => (p.flags & (SymbolFlags.Method | SymbolFlags.Accessor)) !== 0)
    ? literal
    : undefined;
}

export function isFieldLiteralOfClass(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined || !MISSING_MEMBERS_CODES.has(diagnostic.code)) return false;
  const value = assignedExpressionAt(context, spanOfCheckerDiagnostic(diagnostic));
  return value !== undefined && literalLacksOnlyMethods(checker, value) !== undefined;
}

export function isFieldLiteralArgumentOfClass(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const checker = context.checker;
  const argument = argumentAt(context, spanOfCheckerDiagnostic(diagnostic))?.argument;
  if (checker === undefined || argument === undefined) return false;
  const literal = literalLacksOnlyMethods(checker, argument);
  const target = literal === undefined ? undefined : checker.getContextualType(literal);
  if (literal === undefined || target === undefined) return false;
  return checker.getPropertiesOfType(checker.getTypeAtLocation(literal)).every((given) => {
    const declared = target.getProperty(given.name);
    return (
      declared !== undefined &&
      checker.isTypeAssignableTo(
        checker.getTypeOfSymbolAtLocation(given, literal),
        checker.getTypeOfSymbolAtLocation(declared, literal),
      )
    );
  });
}

export function isRemovedCallCallbackParameter(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const name = nodeAtPosition(context.sourceFile, diagnostic.pos);
  const parameter = name.parent;
  if (parameter === undefined || !isParameterDeclaration(parameter) || parameter.name !== name)
    return false;
  const callback = parameter.parent;
  const call = callback.parent;
  if (!isArrowFunction(callback) && !isFunctionExpression(callback)) return false;
  if (!isCallExpression(call) || !call.arguments.includes(callback)) return false;
  return (
    isIdentifier(call.expression) &&
    (isRemovedCall(call.expression.text) ||
      ((call.expression.text === 'any' || call.expression.text === 'all') &&
        call.arguments.length > 1))
  );
}

export function isPhonyAssignmentTarget(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const target = nodeAtPosition(context.sourceFile, diagnostic.pos);
  if (!isIdentifier(target) || target.text !== '_') return false;
  const assignment = target.parent;
  if (
    assignment === undefined ||
    !isBinaryExpression(assignment) ||
    assignment.left !== target ||
    assignment.operatorToken.kind !== SyntaxKind.EqualsToken
  ) {
    return false;
  }
  if (isExpressionStatement(assignment.parent)) return true;
  if (
    isForStatement(assignment.parent) &&
    (assignment.parent.incrementor === assignment || assignment.parent.initializer === assignment)
  ) {
    return true;
  }
  let body: Node = assignment;
  while (isParenthesizedExpression(body.parent)) body = body.parent;
  const arrow = body.parent;
  return (
    isArrowFunction(arrow) &&
    arrow.body === body &&
    (arrow.type === undefined || arrow.type.kind === SyntaxKind.VoidKeyword)
  );
}

export function isLostBrandMember(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const pos = diagnostic.pos;
  let node: Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined && !isPropertyAccessExpression(node)) node = node.parent;
  if (node === undefined || node.name.getStart(context.sourceFile) !== pos) return false;
  return isLostBrandObject(context, node.expression);
}

export function isNullableImplicitReturn(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.pos);
  if (diagnostic.code === 2322) {
    while (node !== undefined && !isReturnStatement(node) && !isFunctionLike(node))
      node = node.parent;
    if (node === undefined || !isReturnStatement(node) || node.expression !== undefined)
      return false;
  }
  while (node !== undefined && !isFunctionLike(node)) node = node.parent;
  if (node === undefined || context.checker === undefined || !isFunctionLikeDeclaration(node))
    return false;
  const signature = context.checker.getSignatureFromDeclaration(node);
  if (signature === undefined) return false;
  const result = context.checker.getReturnTypeOfSignature(signature);
  return (
    isUnionType(result) &&
    result.getTypes().some((t) => (t.flags & TypeFlags.Null) !== 0) &&
    result.getTypes().some((t) => (t.flags & (TypeFlags.Null | TypeFlags.Undefined)) === 0)
  );
}

export function isUnannotatedParameter(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const node = nodeAtPosition(context.sourceFile, diagnostic.pos);
  return (
    node !== undefined &&
    node.parent !== undefined &&
    isParameterDeclaration(node.parent) &&
    node.parent.name === node &&
    node.parent.type === undefined &&
    isImplicitParameter(node.parent)
  );
}

export function isNameOfClassDeclaration(
  context: DiagnosticFilterContext,
  diagnostic: Diagnostic,
): boolean {
  const node = nodeAtPosition(context.sourceFile, diagnostic.pos);
  const declaration = node?.parent;
  return (
    node !== undefined &&
    declaration !== undefined &&
    isClassDeclaration(declaration) &&
    declaration.name === node
  );
}
