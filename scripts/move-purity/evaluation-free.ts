import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  ClassElement,
  ClassLikeDeclaration,
  Declaration,
  Expression,
  HeritageClauseElement,
  Identifier,
  NewExpression,
  Node,
  ObjectLiteralExpression,
  PropertyAccessExpression,
  PropertyName,
  VariableDeclaration,
} from 'typescript/ast';
import {
  canHaveDecorators,
  canHaveModifiers,
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBigIntLiteral,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isClassExpression,
  isComputedPropertyName,
  isConditionalExpression,
  isDecorator,
  isEnumDeclaration,
  isEnumMember,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isNoSubstitutionTemplateLiteral,
  isNonNullExpression,
  isNumericLiteral,
  isObjectLiteralExpression,
  isOmittedExpression,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isRegularExpressionLiteral,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isSourceFile,
  isSpreadAssignment,
  isSpreadElement,
  isStringLiteral,
  isTemplateExpression,
  isTypeAssertion,
  isTypeOfExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
  isVoidExpression,
} from 'typescript/ast/is';
import {
  OPERATORS_WITH_EFFECTS,
  calleeName,
  describeNode,
  isAssignment,
  isGlobalName,
  resolvedDeclaration,
  unwrap,
  type EvaluationContext,
  type State,
} from './evaluation-state.js';
import {
  ACCEPTED_CLASS_MEMBER_KINDS,
  ACCEPTED_EXPRESSION_KINDS,
  ACCEPTED_OBJECT_MEMBER_KINDS,
  isAccepted,
} from './accepted-kinds.js';
import { isLibConstructor } from './lib-globals.js';
import { isPrimitiveLiteral } from './primitive-values.js';

export { describeNode, type EvaluationContext };

export const EVALUATION_FREE_CALLS: readonly string[] = [
  'Object.freeze',
  'new Map',
  'new Set',
  'new WeakMap',
  'new WeakSet',
  'Symbol',
  'Symbol.for',
];

const NAMES_WITHOUT_DECLARATION = new Set(['undefined', 'NaN', 'Infinity']);

function isFreeConst(declaration: VariableDeclaration, st: State): boolean {
  const list = declaration.parent;
  if (!isVariableDeclarationList(list) || !(list.flags & NodeFlags.Const)) return false;
  if (!isIdentifier(declaration.name) || declaration.initializer === undefined) return false;
  if (st.visiting.has(declaration)) return false;
  st.visiting.add(declaration);
  const reason = expressionReason(declaration.initializer, st);
  st.visiting.delete(declaration);
  return reason === undefined;
}

function declarationReason(declaration: Declaration, node: Node, st: State): string | undefined {
  if (isFunctionDeclaration(declaration)) return undefined;
  if (isClassDeclaration(declaration) || isEnumDeclaration(declaration)) return undefined;
  if (isEnumMember(declaration)) return undefined;
  if (isVariableDeclaration(declaration) && isFreeConst(declaration, st)) return undefined;
  return `reference to ${SyntaxKind[declaration.kind]} ${describeNode(node)}`;
}

function chainRoot(node: PropertyAccessExpression): Identifier | undefined {
  let current: Expression = node;
  while (isPropertyAccessExpression(current)) {
    if (current.questionDotToken !== undefined || !isIdentifier(current.name)) return undefined;
    current = current.expression;
  }
  return isIdentifier(current) ? current : undefined;
}

const PRIMITIVE_OPERATORS = [
  SyntaxKind.PlusToken,
  SyntaxKind.MinusToken,
  SyntaxKind.ExclamationToken,
  SyntaxKind.TildeToken,
];

function propertyReason(node: PropertyAccessExpression, st: State): string | undefined {
  const { checker } = st.ctx;
  const root = chainRoot(node);
  if (!root) return `not a plain property chain ${describeNode(node)}`;
  const rootSymbol = checker.getSymbolAtLocation(root);
  const rootDeclaration = rootSymbol && resolvedDeclaration(rootSymbol, st);
  if (!rootDeclaration) return `unresolved ${describeNode(node)}`;
  const finalSymbol = checker.getSymbolAtLocation(node.name);
  const finalDeclaration = finalSymbol && resolvedDeclaration(finalSymbol, st);
  if (isEnumDeclaration(rootDeclaration)) return undefined;
  if (isSourceFile(rootDeclaration) && finalDeclaration) {
    return declarationReason(finalDeclaration, node, st);
  }
  return `reference to ${SyntaxKind[rootDeclaration.kind]} ${describeNode(node)}`;
}

function referenceReason(
  node: Identifier | PropertyAccessExpression,
  st: State,
): string | undefined {
  if (isPropertyAccessExpression(node)) return propertyReason(node, st);
  const { checker } = st.ctx;
  const parent = node.parent;
  const symbol =
    isShorthandPropertyAssignment(parent) && parent.name === node
      ? checker.getShorthandAssignmentValueSymbol(parent)
      : checker.getSymbolAtLocation(node);
  const declaration = symbol && resolvedDeclaration(symbol, st);
  if (!declaration) {
    return NAMES_WITHOUT_DECLARATION.has(node.text)
      ? undefined
      : `unresolved ${describeNode(node)}`;
  }
  return declarationReason(declaration, node, st);
}

export function primitiveReason(expression: Expression, st: State): string | undefined {
  if (!isAccepted(ACCEPTED_EXPRESSION_KINDS, expression)) return describeNode(expression);
  if (isPrimitiveLiteral(expression)) return undefined;
  if (isBigIntLiteral(expression)) return undefined;
  if (isTemplateExpression(expression)) {
    for (const span of expression.templateSpans) {
      const reason = primitiveReason(span.expression, st);
      if (reason !== undefined) return reason;
    }
    return undefined;
  }
  if (
    isParenthesizedExpression(expression) ||
    isAsExpression(expression) ||
    isSatisfiesExpression(expression) ||
    isNonNullExpression(expression) ||
    isTypeAssertion(expression) ||
    isTypeOfExpression(expression) ||
    isVoidExpression(expression)
  ) {
    return primitiveReason(expression.expression, st);
  }
  if (isPrefixUnaryExpression(expression)) {
    return PRIMITIVE_OPERATORS.includes(expression.operator)
      ? primitiveReason(expression.operand, st)
      : describeNode(expression);
  }
  if (isBinaryExpression(expression)) {
    const kind = expression.operatorToken.kind;
    if (isAssignment(kind) || OPERATORS_WITH_EFFECTS.has(kind)) return describeNode(expression);
    return primitiveReason(expression.left, st) ?? primitiveReason(expression.right, st);
  }
  if (isConditionalExpression(expression)) {
    return (
      primitiveReason(expression.condition, st) ??
      primitiveReason(expression.whenTrue, st) ??
      primitiveReason(expression.whenFalse, st)
    );
  }
  if (isIdentifier(expression) || isPropertyAccessExpression(expression)) {
    return primitiveReferenceReason(expression, st);
  }
  return describeNode(expression);
}

function primitiveReferenceReason(
  node: Identifier | PropertyAccessExpression,
  st: State,
): string | undefined {
  const reason = referenceReason(node, st);
  if (reason !== undefined) return reason;
  const { checker } = st.ctx;
  const target = isIdentifier(node) ? node : node.name;
  const symbol = checker.getSymbolAtLocation(target);
  const declaration = symbol && resolvedDeclaration(symbol, st);
  if (!declaration) return undefined;
  if (isEnumMember(declaration)) return undefined;
  if (isVariableDeclaration(declaration) && declaration.initializer) {
    if (st.visiting.has(declaration)) return describeNode(node);
    st.visiting.add(declaration);
    const inner = primitiveReason(declaration.initializer, st);
    st.visiting.delete(declaration);
    return inner;
  }
  return `not a primitive ${describeNode(node)}`;
}

const isLiteralArgument = (node: Expression): boolean =>
  isStringLiteral(node) || isNumericLiteral(node) || isNoSubstitutionTemplateLiteral(node);

function callReason(call: CallExpression | NewExpression, st: State): string | undefined {
  const name = calleeName(call.expression);
  const isNew = isNewExpression(call);
  const key = name === undefined ? undefined : `${isNew ? 'new ' : ''}${name}`;
  const args = call.arguments ?? [];
  const refuse = (): string => describeNode(call);
  if (key === undefined || !EVALUATION_FREE_CALLS.includes(key) || !isGlobalName(call, st)) {
    return refuse();
  }
  if (key === 'Symbol' || key === 'Symbol.for') {
    const needed = key === 'Symbol.for' ? 1 : args.length;
    const ok = args.length === needed && args.length <= 1 && args.every(isLiteralArgument);
    return ok ? undefined : refuse();
  }
  if (key === 'Object.freeze') {
    const literal = args.length === 1 ? unwrap(args[0]!) : undefined;
    const isLiteral =
      literal !== undefined &&
      (isObjectLiteralExpression(literal) || isArrayLiteralExpression(literal));
    return isLiteral ? expressionReason(literal, st) : refuse();
  }
  if (args.length === 0) return undefined;
  const literal = args.length === 1 ? unwrap(args[0]!) : undefined;
  if (literal === undefined || !isArrayLiteralExpression(literal)) return refuse();
  const keyed = key === 'new Map' || key === 'new WeakMap';
  return literal.elements.every((entry) => isCollectionEntry(entry, keyed, st))
    ? undefined
    : refuse();
}

function isEntryAtom(node: Expression, st: State): boolean {
  const atom = unwrap(node);
  if (isPrimitiveLiteral(atom) || isBigIntLiteral(atom)) return true;
  if (isArrowFunction(atom) || isFunctionExpression(atom)) return true;
  if (!isIdentifier(atom)) return false;
  const symbol = st.ctx.checker.getSymbolAtLocation(atom);
  const declaration = symbol && resolvedDeclaration(symbol, st);
  return (
    declaration !== undefined &&
    (isFunctionDeclaration(declaration) ||
      isClassDeclaration(declaration) ||
      isEnumDeclaration(declaration))
  );
}

function isCollectionEntry(entry: Expression, keyed: boolean, st: State): boolean {
  if (!keyed) return isEntryAtom(entry, st);
  const pair = unwrap(entry);
  return (
    isArrayLiteralExpression(pair) &&
    pair.elements.length === 2 &&
    pair.elements.every((element) => isEntryAtom(element, st))
  );
}

function nameReason(name: PropertyName | undefined, st: State): string | undefined {
  return name !== undefined && isComputedPropertyName(name)
    ? primitiveReason(name.expression, st)
    : undefined;
}

const hasDecorators = (node: Node): boolean =>
  canHaveDecorators(node) && (node.modifiers?.filter(isDecorator)?.length ?? 0) > 0;

const isStatic = (member: ClassElement): boolean =>
  canHaveModifiers(member) &&
  (member.getModifiers()?.some((m) => m.kind === SyntaxKind.StaticKeyword) ?? false);

function memberReason(member: ClassElement, st: State): string | undefined {
  if (!isAccepted(ACCEPTED_CLASS_MEMBER_KINDS, member) || hasDecorators(member)) {
    return describeNode(member);
  }
  if (isFunctionLike(member) && member.parameters.some(hasDecorators)) {
    return describeNode(member);
  }
  const named = nameReason((member as { name?: PropertyName }).name, st);
  if (named !== undefined) return named;
  if (isPropertyDeclaration(member) && isStatic(member) && member.initializer) {
    return expressionReason(member.initializer, st);
  }
  return undefined;
}

function baseReason(base: Identifier | PropertyAccessExpression, st: State): string | undefined {
  const reason = referenceReason(base, st);
  if (reason === undefined || !isIdentifier(base)) return reason;
  const declared = st.ctx.checker.getSymbolAtLocation(base) !== undefined;
  return !declared && isLibConstructor(base.text) ? undefined : reason;
}

function heritageReason(type: HeritageClauseElement, st: State): string | undefined {
  if (type.kind !== SyntaxKind.ExpressionWithTypeArguments) return describeNode(type);
  const base = type.expression;
  return isIdentifier(base) || isPropertyAccessExpression(base)
    ? baseReason(base, st)
    : describeNode(base);
}

export function classReason(node: ClassLikeDeclaration, st: State): string | undefined {
  if (hasDecorators(node)) return describeNode(node);
  for (const clause of node.heritageClauses ?? []) {
    if (clause.token !== SyntaxKind.ExtendsKeyword) continue;
    for (const type of clause.types) {
      const reason = heritageReason(type, st);
      if (reason !== undefined) return reason;
    }
  }
  for (const member of node.members) {
    const reason = memberReason(member, st);
    if (reason !== undefined) return reason;
  }
  return undefined;
}

function objectReason(literal: ObjectLiteralExpression, st: State): string | undefined {
  for (const property of literal.properties) {
    let reason: string | undefined;
    if (!isAccepted(ACCEPTED_OBJECT_MEMBER_KINDS, property)) reason = describeNode(property);
    else if (isShorthandPropertyAssignment(property) && isIdentifier(property.name)) {
      reason = referenceReason(property.name, st);
    } else if (isPropertyAssignment(property)) {
      reason = nameReason(property.name, st) ?? expressionReason(property.initializer, st);
    } else if (!isSpreadAssignment(property)) reason = nameReason(property.name, st);
    if (reason !== undefined) return reason;
  }
  return undefined;
}

export function expressionReason(expression: Expression, st: State): string | undefined {
  if (!isAccepted(ACCEPTED_EXPRESSION_KINDS, expression)) return describeNode(expression);
  if (
    isNumericLiteral(expression) ||
    isBigIntLiteral(expression) ||
    isStringLiteral(expression) ||
    isNoSubstitutionTemplateLiteral(expression) ||
    isRegularExpressionLiteral(expression) ||
    isArrowFunction(expression) ||
    isFunctionExpression(expression)
  ) {
    return undefined;
  }
  switch (expression.kind) {
    case SyntaxKind.TrueKeyword:
    case SyntaxKind.FalseKeyword:
    case SyntaxKind.NullKeyword:
      return undefined;
    default:
  }
  if (isTemplateExpression(expression)) {
    for (const span of expression.templateSpans) {
      const reason = primitiveReason(span.expression, st);
      if (reason !== undefined) return reason;
    }
    return undefined;
  }
  if (isClassExpression(expression)) return classReason(expression, st);
  if (isObjectLiteralExpression(expression)) return objectReason(expression, st);
  if (isArrayLiteralExpression(expression)) {
    for (const element of expression.elements) {
      if (isOmittedExpression(element)) continue;
      const reason = isSpreadElement(element)
        ? describeNode(element)
        : expressionReason(element, st);
      if (reason !== undefined) return reason;
    }
    return undefined;
  }
  if (
    isParenthesizedExpression(expression) ||
    isAsExpression(expression) ||
    isSatisfiesExpression(expression) ||
    isNonNullExpression(expression) ||
    isTypeAssertion(expression)
  ) {
    return expressionReason(expression.expression, st);
  }
  if (isTypeOfExpression(expression) || isVoidExpression(expression)) {
    return primitiveReason(expression.expression, st);
  }
  if (isPrefixUnaryExpression(expression)) {
    const pure = [
      SyntaxKind.PlusToken,
      SyntaxKind.MinusToken,
      SyntaxKind.ExclamationToken,
      SyntaxKind.TildeToken,
    ].includes(expression.operator);
    return pure ? primitiveReason(expression.operand, st) : describeNode(expression);
  }
  if (isBinaryExpression(expression)) {
    const kind = expression.operatorToken.kind;
    if (isAssignment(kind) || OPERATORS_WITH_EFFECTS.has(kind)) return describeNode(expression);
    return primitiveReason(expression.left, st) ?? primitiveReason(expression.right, st);
  }
  if (isConditionalExpression(expression)) {
    return (
      primitiveReason(expression.condition, st) ??
      expressionReason(expression.whenTrue, st) ??
      expressionReason(expression.whenFalse, st)
    );
  }
  if (isIdentifier(expression) || isPropertyAccessExpression(expression)) {
    return referenceReason(expression, st);
  }
  if (isCallExpression(expression) || isNewExpression(expression)) {
    return callReason(expression, st);
  }
  return describeNode(expression);
}
