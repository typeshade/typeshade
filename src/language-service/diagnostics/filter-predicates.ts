import { ts } from '../../compiler/ts/api/index.js';
import { isImplicitParameter } from '../../compiler/ts/implicit-parameters.js';
import { isRemovedCall } from '../../compiler/ts/removed-names.js';
import { QUALIFIER_DECORATORS } from '../../compiler/ts/decorated-form.js';
import { nodeAtPosition } from '../positions.js';
import type { DiagnosticFilterContext } from './types.js';
import { isLostBrandObject } from './erased-value.js';
import { argumentAt, assignedExpressionAt, unwrapped } from './call-sites.js';
import { MISSING_MEMBERS_CODES } from './rule-code.js';

function isTopLevelFunctionDeclaration(node: ts.Node): node is ts.FunctionDeclaration {
  return (
    ts.isFunctionDeclaration(node) &&
    node.parent !== undefined &&
    (ts.isSourceFile(node.parent) || ts.isModuleBlock(node.parent))
  );
}

function decoratorAt(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): ts.Decorator | undefined {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  while (node !== undefined && !ts.isDecorator(node)) node = node.parent;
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
  diagnostic: ts.Diagnostic,
): boolean {
  const node = decoratorAt(context, diagnostic);
  if (node === undefined || !isTopLevelFunctionDeclaration(node.parent)) return false;
  let e: ts.Expression = node.expression;
  if (ts.isCallExpression(e)) e = e.expression;
  return ts.isIdentifier(e) && FUNCTION_ATTRIBUTES.has(e.text);
}

export function isDecoratorOnTopLevelFunctionParameter(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const decorated = decoratorAt(context, diagnostic)?.parent;
  return (
    decorated !== undefined &&
    ts.isParameter(decorated) &&
    decorated.parent !== undefined &&
    isTopLevelFunctionDeclaration(decorated.parent)
  );
}

export function isQualifierOnModuleFunction(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  while (node !== undefined && !ts.isDecorator(node)) node = node.parent;
  if (node === undefined || !ts.isIdentifier(node.expression)) return false;
  if (!QUALIFIER_DECORATORS.has(node.expression.text)) return false;
  const parameter = node.parent;
  return (
    parameter !== undefined &&
    ts.isParameter(parameter) &&
    parameter.parent !== undefined &&
    isTopLevelFunctionDeclaration(parameter.parent)
  );
}

export function isArraySizeValueTypeArgument(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  while (node !== undefined && !ts.isIdentifier(node)) node = node.parent;
  if (node === undefined || !ts.isTypeReferenceNode(node.parent) || node.parent.typeName !== node) {
    return false;
  }
  const arrayType = node.parent.parent;
  return (
    ts.isTypeReferenceNode(arrayType) &&
    ts.isIdentifier(arrayType.typeName) &&
    arrayType.typeName.text === 'array' &&
    arrayType.typeArguments?.[1] === node.parent
  );
}

function literalLacksOnlyMethods(
  checker: ts.TypeChecker,
  value: ts.Expression,
): ts.ObjectLiteralExpression | undefined {
  const literal = unwrapped(value);
  if (!ts.isObjectLiteralExpression(literal)) return undefined;
  const target = checker.getContextualType(literal);
  if (target === undefined) return undefined;
  const given = new Set(
    checker.getPropertiesOfType(checker.getTypeAtLocation(literal)).map((p) => p.getName()),
  );
  const missing = checker
    .getPropertiesOfType(target)
    .filter((p) => !given.has(p.getName()) && (p.flags & ts.SymbolFlags.Optional) === 0);
  return missing.length > 0 &&
    missing.every((p) => (p.flags & (ts.SymbolFlags.Method | ts.SymbolFlags.Accessor)) !== 0)
    ? literal
    : undefined;
}

export function isFieldLiteralOfClass(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  if (checker === undefined || !MISSING_MEMBERS_CODES.has(diagnostic.code)) return false;
  const value = assignedExpressionAt(context, diagnostic);
  return value !== undefined && literalLacksOnlyMethods(checker, value) !== undefined;
}

export function isFieldLiteralArgumentOfClass(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const checker = context.checker;
  const argument = argumentAt(context, diagnostic)?.argument;
  if (checker === undefined || argument === undefined) return false;
  const literal = literalLacksOnlyMethods(checker, argument);
  const target = literal === undefined ? undefined : checker.getContextualType(literal);
  if (literal === undefined || target === undefined) return false;
  return checker.getPropertiesOfType(checker.getTypeAtLocation(literal)).every((given) => {
    const declared = target.getProperty(given.getName());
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
  diagnostic: ts.Diagnostic,
): boolean {
  const name = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  const parameter = name.parent;
  if (parameter === undefined || !ts.isParameter(parameter) || parameter.name !== name)
    return false;
  const callback = parameter.parent;
  const call = callback.parent;
  if (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) return false;
  if (!ts.isCallExpression(call) || !call.arguments.includes(callback)) return false;
  return (
    ts.isIdentifier(call.expression) &&
    (isRemovedCall(call.expression.text) ||
      ((call.expression.text === 'any' || call.expression.text === 'all') &&
        call.arguments.length > 1))
  );
}

export function isPhonyAssignmentTarget(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const target = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  if (!ts.isIdentifier(target) || target.text !== '_') return false;
  const assignment = target.parent;
  if (
    assignment === undefined ||
    !ts.isBinaryExpression(assignment) ||
    assignment.left !== target ||
    assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken
  ) {
    return false;
  }
  if (ts.isExpressionStatement(assignment.parent)) return true;
  if (
    ts.isForStatement(assignment.parent) &&
    (assignment.parent.incrementor === assignment || assignment.parent.initializer === assignment)
  ) {
    return true;
  }
  let body: ts.Node = assignment;
  while (ts.isParenthesizedExpression(body.parent)) body = body.parent;
  const arrow = body.parent;
  return (
    ts.isArrowFunction(arrow) &&
    arrow.body === body &&
    (arrow.type === undefined || arrow.type.kind === ts.SyntaxKind.VoidKeyword)
  );
}

export function isLostBrandMember(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const pos = diagnostic.start ?? 0;
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, pos);
  while (node !== undefined && !ts.isPropertyAccessExpression(node)) node = node.parent;
  if (node === undefined || node.name.getStart(context.sourceFile) !== pos) return false;
  return isLostBrandObject(context, node.expression);
}

export function isNullableImplicitReturn(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  let node: ts.Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  if (diagnostic.code === 2322) {
    while (node !== undefined && !ts.isReturnStatement(node) && !ts.isFunctionLike(node))
      node = node.parent;
    if (node === undefined || !ts.isReturnStatement(node) || node.expression !== undefined)
      return false;
  }
  while (node !== undefined && !ts.isFunctionLike(node)) node = node.parent;
  if (
    node === undefined ||
    context.checker === undefined ||
    !ts.isFunctionLike(node) ||
    !('body' in node)
  )
    return false;
  const signature = context.checker.getSignatureFromDeclaration(node);
  if (signature === undefined) return false;
  const result = context.checker.getReturnTypeOfSignature(signature);
  return (
    result.isUnion() &&
    result.types.some((t) => (t.flags & ts.TypeFlags.Null) !== 0) &&
    result.types.some((t) => (t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)) === 0)
  );
}

export function isUnannotatedParameter(
  context: DiagnosticFilterContext,
  diagnostic: ts.Diagnostic,
): boolean {
  const node = nodeAtPosition(context.sourceFile, diagnostic.start ?? 0);
  return (
    node !== undefined &&
    node.parent !== undefined &&
    ts.isParameter(node.parent) &&
    node.parent.name === node &&
    node.parent.type === undefined &&
    isImplicitParameter(node.parent)
  );
}
