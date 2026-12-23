import type {
  ClassDeclaration,
  ClassLikeDeclaration,
  Expression,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  ObjectBindingPattern,
  SourceFile,
  Statement,
} from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import { isCodeSignature } from '../syntax/code-signature.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { writtenText } from '../written-context.js';
import {
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBreakOrContinueStatement,
  isCallExpression,
  isClassDeclaration,
  isClassLikeDeclaration,
  isClassStaticBlockDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isExpressionStatement,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isLabeledStatement,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isObjectBindingPattern,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isShorthandPropertyAssignment,
  isStringLiteral,
  isTypeNode,
  isVariableDeclaration,
  isVariableStatement,
  isNewExpression,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isParameterDeclaration,
} from 'typescript/ast/is';
import {
  isAccessor,
  declarationNamed,
  isCalled,
  isNamespace,
  isStaticMember,
  membersOf,
  namesNamespace,
  namespaceMembersNamed,
  receiverOf,
  type MemberUse,
} from './resolve.js';

type Declared = FunctionLikeDeclaration | ClassDeclaration;

const fieldValues = (holder: ClassLikeDeclaration, isStatic = false): readonly Expression[] =>
  holder.members.flatMap((m) =>
    isPropertyDeclaration(m) && isStaticMember(m) === isStatic && m.initializer !== undefined
      ? [m.initializer]
      : [],
  );

const valuesOfNew = (holder: ClassLikeDeclaration): readonly Node[] => [
  ...fieldValues(holder),
  ...(holder.heritageClauses ?? [])
    .filter((c) => c.token === SyntaxKind.ExtendsKeyword)
    .flatMap((c) => c.types.map(heritageTarget)),
];

const valuesOfMade = (holder: ClassLikeDeclaration): readonly Node[] => [
  ...valuesOfNew(holder),
  ...fieldValues(holder, true),
  ...holder.members.filter((m) => isConstructorDeclaration(m) || isClassStaticBlockDeclaration(m)),
];

function functionsOf(statement: Statement): readonly Declared[] {
  const held = (e: Expression | undefined): Declared[] =>
    e !== undefined && (isArrowFunction(e) || isFunctionExpression(e)) ? [e] : [];
  if (isModuleDeclaration(statement)) {
    const body = statement.body;
    if (body === undefined) return [];
    return isModuleBlock(body)
      ? body.statements.flatMap(functionsOf)
      : isModuleDeclaration(body)
        ? functionsOf(body)
        : [];
  }
  if (isFunctionDeclaration(statement)) return [statement];
  if (isVariableStatement(statement))
    return statement.declarationList.declarations.flatMap((d) => held(d.initializer));
  if (!isClassDeclaration(statement)) return [];
  const members = statement.members.flatMap((m) =>
    isPropertyDeclaration(m)
      ? held(m.initializer)
      : isMethodDeclaration(m) || isConstructorDeclaration(m) || isAccessor(m)
        ? [m]
        : [],
  );
  return members.some(isConstructorDeclaration) ? members : [...members, statement];
}

export function declarationKey(node: Node | undefined): Node | undefined {
  if (node === undefined) return undefined;
  if (isClassDeclaration(node))
    return node.members.find((m) => isConstructorDeclaration(m) && m.body !== undefined) ?? node;
  if (
    (isVariableDeclaration(node) || isPropertyDeclaration(node)) &&
    node.initializer !== undefined &&
    (isArrowFunction(node.initializer) || isFunctionExpression(node.initializer))
  )
    return node.initializer;
  return node;
}

const isName = (node: Identifier): boolean => {
  const parent = node.parent;
  if (isShorthandPropertyAssignment(parent)) return false;
  if (isBindingElement(parent) && parent.propertyName === node) return true;
  if (isLabeledStatement(parent) || isBreakOrContinueStatement(parent)) return true;
  return (parent as { readonly name?: Node }).name === node;
};

const isAssignment = (kind: SyntaxKind): boolean =>
  kind >= SyntaxKind.FirstAssignment && kind <= SyntaxKind.LastAssignment;

function writtenBy(node: Node): Expression | undefined {
  if (isBinaryExpression(node) && isAssignment(node.operatorToken.kind))
    return node.operatorToken.kind === SyntaxKind.EqualsToken || isExpressionStatement(node.parent)
      ? node.left
      : undefined;
  return (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken) &&
    isExpressionStatement(node.parent)
    ? node.operand
    : undefined;
}

const VALUE_TYPE =
  /^(?:f16|f32|f64|i32|u32|bool|number|boolean|void|array|(?:vec[234]|mat[234](?:x[234])?)(?:b|f|h|i|u|f64)?|\d+)$/;

function isValueType(type: Node | undefined): boolean {
  const text = type === undefined ? '' : writtenText(type);
  return (
    /^[\w<>,\s]+$/.test(text) &&
    text.split(/\W+/).every((word) => word === '' || VALUE_TYPE.test(word))
  );
}

function answersThroughItsIr(key: Node): boolean {
  if (isClassLikeDeclaration(key) || isClassLikeDeclaration(key.parent)) return false;
  return (
    isCodeSignature(key) &&
    key.typeParameters === undefined &&
    isValueType(key.type) &&
    key.parameters.every(({ type }) => isValueType(type))
  );
}

const isGiven = (argument: Expression): boolean =>
  isNumericLiteral(argument) ||
  isPrefixUnaryExpression(argument) ||
  isBinaryExpression(argument) ||
  isNewExpression(argument);

function defaultsLeftOut(key: Node, reference: Node): readonly Node[] {
  if (!isCodeSignature(key)) return [];
  const call = reference.parent;
  const given =
    (isCallExpression(call) || isNewExpression(call)) && call.expression === reference
      ? (call.arguments ?? [])
      : [];
  return key.parameters.filter(
    (p, i) => p.initializer !== undefined && !(given[i] !== undefined && isGiven(given[i])),
  );
}

function readBy(key: Node): readonly Node[] {
  if (isVariableDeclaration(key) || isParameterDeclaration(key))
    return key.initializer === undefined ? [] : [key.initializer];
  if (isClassDeclaration(key)) return valuesOfNew(key);
  if (!isCodeSignature(key)) return [];
  const made = isConstructorDeclaration(key) && isClassDeclaration(key.parent) ? key.parent : key;
  const { body } = key as { readonly body?: Node };
  return [
    ...(isClassDeclaration(made) ? valuesOfNew(made) : []),
    ...(body === undefined ? [] : [body]),
  ];
}

export type IgnoresArgument = (called: Node, index: number) => boolean;

function referencesIn(
  nodes: readonly Node[],
  sourceFile: SourceFile,
  ignores: IgnoresArgument,
): ReadonlySet<Node> {
  const references = new Set<Node>();
  const add = (named: readonly Node[], at: Node): void => {
    for (const node of named) {
      const key = declarationKey(node)!;
      references.add(key);
      for (const parameter of defaultsLeftOut(key, at)) references.add(parameter);
    }
  };
  const access = (from: Expression, name: string, use: MemberUse, at: Node): void => {
    const inNamespace =
      use !== 'written' && namesNamespace(sourceFile, from)
        ? namespaceMembersNamed(sourceFile, name)
        : [];
    add(inNamespace, at);
    if (inNamespace.length === 0 || !isNamespace(from))
      add(membersOf(sourceFile, from, name, use), at);
  };
  const destructure = (pattern: ObjectBindingPattern, from: Expression): void => {
    for (const element of pattern.elements) {
      const member = element.propertyName ?? element.name;
      if (member === undefined) continue;
      if (element.dotDotDotToken !== undefined)
        add(receiverOf(from)?.holder.members ?? [], element);
      else if (isIdentifier(member) || isStringLiteral(member) || isPrivateIdentifier(member))
        access(from, member.text, 'read', element);
    }
  };
  const visitReceiver = (from: Expression): void => {
    const named = isIdentifier(from) ? declarationNamed(from.text, from) : undefined;
    if (named === undefined || !isClassDeclaration(named)) visit(from);
  };
  const visitTarget = (target: Expression): void => {
    if (isPropertyAccessExpression(target)) {
      access(target.expression, target.name.text, 'written', target);
      visitTarget(target.expression);
    } else if (isElementAccessExpression(target)) {
      visit(target.argumentExpression);
      visitTarget(target.expression);
    } else if (!isIdentifier(target)) visit(target);
  };
  const isIgnored = (argument: Expression, index: number, callee: Expression): boolean => {
    if (!isIdentifier(argument) || !isIdentifier(callee)) return false;
    const key = declarationKey(declarationNamed(callee.text, callee));
    return key !== undefined && answersThroughItsIr(key) && ignores(key, index);
  };
  const visit = (node: Node): void => {
    if (isArrowFunction(node) || isFunctionExpression(node)) references.add(node);
    const target = writtenBy(node);
    if (target !== undefined) {
      visitTarget(target);
      if (isBinaryExpression(node)) visit(node.right);
    } else if (isExpressionWithTypeArguments(node)) visit(node.expression);
    else if (isTypeNode(node)) return;
    else if (isIdentifier(node)) {
      if (isName(node)) return;
      const named = declarationNamed(node.text, node);
      add(named === undefined ? [] : [named], node);
    } else if (isPropertyAccessExpression(node)) {
      access(node.expression, node.name.text, isCalled(node) ? 'called' : 'read', node);
      visitReceiver(node.expression);
    } else if (
      isElementAccessExpression(node) &&
      (isStringLiteral(node.argumentExpression) ||
        isNoSubstitutionTemplateLiteral(node.argumentExpression))
    ) {
      access(
        node.expression,
        node.argumentExpression.text,
        isCalled(node) ? 'called' : 'read',
        node,
      );
      visitReceiver(node.expression);
    } else if (isCallExpression(node)) {
      visit(node.expression);
      node.arguments
        .filter((argument, i) => !isIgnored(argument, i, node.expression))
        .forEach(visit);
    } else if (isClassLikeDeclaration(node)) valuesOfMade(node).forEach(visit);
    else {
      if (
        isVariableDeclaration(node) &&
        isObjectBindingPattern(node.name) &&
        node.initializer !== undefined
      )
        destructure(node.name, node.initializer);
      node.forEachChild(visit);
    }
  };
  nodes.forEach(visit);
  return references;
}

export interface References {
  readonly used: ReadonlySet<Node>;
  readonly read: ReadonlySet<Node>;
}

const NOTHING: ReadonlySet<Node> = new Set();

export function referencesOfUnlowered(
  sourceFile: SourceFile,
  statements: readonly Statement[],
  lowered: ReadonlySet<Node | undefined>,
  ignores: IgnoresArgument,
): readonly References[] {
  const known = new Map<Node, References>();
  const referencesOf = (key: Node): References => {
    const found = known.get(key);
    if (found !== undefined) return found;
    const isLowered = lowered.has(key);
    const used =
      isLowered && answersThroughItsIr(key)
        ? NOTHING
        : referencesIn(readBy(key), sourceFile, ignores);
    const references = { used, read: isLowered ? NOTHING : used };
    known.set(key, references);
    return references;
  };
  return [...new Set(statements.flatMap(functionsOf))]
    .filter((fn) => !lowered.has(fn))
    .map((fn) => {
      const used = new Set<Node>([fn, ...defaultsLeftOut(fn, fn)]);
      const read = new Set<Node>();
      for (const reference of used) {
        const next = referencesOf(reference);
        for (const node of next.used) used.add(node);
        for (const node of next.read) read.add(node);
      }
      return { used, read };
    });
}
