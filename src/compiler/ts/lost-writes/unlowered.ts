import type {
  ClassDeclaration,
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
import {
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBreakOrContinueStatement,
  isClassDeclaration,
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
  isNoSubstitutionTemplateLiteral,
} from 'typescript/ast/is';
import {
  isAccessor,
  declarationNamed,
  isCalled,
  isStaticMember,
  membersOf,
  namesNamespace,
  namespaceMembersNamed,
  receiverOf,
  type MemberUse,
} from './resolve.js';

type Declared = FunctionLikeDeclaration | ClassDeclaration;

const fieldValues = (holder: ClassDeclaration): readonly Expression[] =>
  holder.members.flatMap((m) =>
    isPropertyDeclaration(m) && !isStaticMember(m) && m.initializer !== undefined
      ? [m.initializer]
      : [],
  );

const valuesOfNew = (holder: ClassDeclaration): readonly Node[] => [
  ...fieldValues(holder),
  ...(holder.heritageClauses ?? [])
    .filter((c) => c.token === SyntaxKind.ExtendsKeyword)
    .flatMap((c) => c.types.map(heritageTarget)),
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

const defaultsOf = (key: Node): readonly Node[] =>
  isCodeSignature(key)
    ? key.parameters.flatMap((p) => (p.initializer === undefined ? [] : [p.initializer]))
    : [];

function readBy(key: Node): readonly Node[] {
  if (isVariableDeclaration(key)) return key.initializer === undefined ? [] : [key.initializer];
  if (isClassDeclaration(key)) return valuesOfNew(key);
  if (!isCodeSignature(key)) return [];
  const made = isConstructorDeclaration(key) && isClassDeclaration(key.parent) ? key.parent : key;
  const { body } = key as { readonly body?: Node };
  return [
    ...(isClassDeclaration(made) ? valuesOfNew(made) : []),
    ...defaultsOf(key),
    ...(body === undefined ? [] : [body]),
  ];
}

function referencesIn(nodes: readonly Node[], sourceFile: SourceFile): ReadonlySet<Node> {
  const references = new Set<Node>();
  const add = (nodes: readonly (Node | undefined)[]): void => {
    for (const node of nodes) if (node !== undefined) references.add(declarationKey(node)!);
  };
  const access = (from: Expression, name: string, use: MemberUse): void => {
    add(membersOf(sourceFile, from, name, use));
    if (use !== 'written' && namesNamespace(sourceFile, from))
      add(namespaceMembersNamed(sourceFile, name));
  };
  const destructure = (pattern: ObjectBindingPattern, from: Expression): void => {
    for (const element of pattern.elements) {
      const member = element.propertyName ?? element.name;
      if (member === undefined) continue;
      if (element.dotDotDotToken !== undefined) add(receiverOf(from)?.holder.members ?? []);
      else if (isIdentifier(member) || isStringLiteral(member) || isPrivateIdentifier(member))
        access(from, member.text, 'read');
    }
  };
  const visitReceiver = (from: Expression): void => {
    const named = isIdentifier(from) ? declarationNamed(from.text, from) : undefined;
    if (named === undefined || !isClassDeclaration(named)) visit(from);
  };
  const visitTarget = (target: Expression): void => {
    if (isPropertyAccessExpression(target)) {
      access(target.expression, target.name.text, 'written');
      visitTarget(target.expression);
    } else if (isElementAccessExpression(target)) {
      visit(target.argumentExpression);
      visitTarget(target.expression);
    } else if (!isIdentifier(target)) visit(target);
  };
  const visit = (node: Node): void => {
    const target = writtenBy(node);
    if (target !== undefined) {
      visitTarget(target);
      if (isBinaryExpression(node)) visit(node.right);
    } else if (isExpressionWithTypeArguments(node)) visit(node.expression);
    else if (isTypeNode(node)) return;
    else if (isIdentifier(node)) {
      if (isName(node)) return;
      const named = declarationNamed(node.text, node);
      add(named === undefined ? namespaceMembersNamed(sourceFile, node.text) : [named]);
    } else if (isPropertyAccessExpression(node)) {
      access(node.expression, node.name.text, isCalled(node) ? 'called' : 'read');
      visitReceiver(node.expression);
    } else if (
      isElementAccessExpression(node) &&
      (isStringLiteral(node.argumentExpression) ||
        isNoSubstitutionTemplateLiteral(node.argumentExpression))
    ) {
      access(node.expression, node.argumentExpression.text, isCalled(node) ? 'called' : 'read');
      visitReceiver(node.expression);
    } else {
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

export function referencesOfUnlowered(
  sourceFile: SourceFile,
  statements: readonly Statement[],
  lowered: ReadonlySet<Node | undefined>,
): readonly References[] {
  const known = new Map<Node, References>();
  const referencesOf = (key: Node): References => {
    const found = known.get(key);
    if (found !== undefined) return found;
    const used = referencesIn(readBy(key), sourceFile);
    const read = lowered.has(key) ? referencesIn(defaultsOf(key), sourceFile) : used;
    known.set(key, { used, read });
    return { used, read };
  };
  return [...new Set(statements.flatMap(functionsOf))]
    .filter((fn) => !lowered.has(fn))
    .map((fn) => {
      const used = new Set([fn as Node]);
      const read = new Set<Node>();
      for (const reference of used) {
        const next = referencesOf(reference);
        for (const node of next.used) used.add(node);
        for (const node of next.read) read.add(node);
      }
      return { used, read };
    });
}
