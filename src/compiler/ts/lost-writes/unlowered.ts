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
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isLabeledStatement,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isObjectBindingPattern,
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
  anyMembersNamed,
  declarationNamed,
  isCalled,
  isStaticMember,
  membersNamed,
  namesNamespace,
  namespaceMembersNamed,
  receiverOf,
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

function referencesIn(fn: Declared, sourceFile: SourceFile): Set<Node> {
  const references = new Set<Node>();
  const add = (nodes: readonly (Node | undefined)[]): void => {
    for (const node of nodes) {
      const key = declarationKey(node);
      if (key === undefined || references.has(key)) continue;
      references.add(key);
      if (isVariableDeclaration(key) && key.initializer !== undefined) visit(key.initializer);
      if (isCodeSignature(key))
        for (const { initializer } of key.parameters)
          if (initializer !== undefined) visit(initializer);
    }
  };
  const destructure = (pattern: ObjectBindingPattern, from: Expression): void => {
    const receiver = receiverOf(from);
    for (const element of pattern.elements) {
      const key = element.propertyName ?? element.name;
      if (key === undefined) continue;
      if (element.dotDotDotToken !== undefined) add(receiver?.holder.members ?? []);
      else if (isIdentifier(key) || isStringLiteral(key) || isPrivateIdentifier(key))
        add(
          receiver === undefined
            ? anyMembersNamed(sourceFile, key.text, false)
            : membersNamed(receiver, key.text),
        );
      if (isIdentifier(key)) add(inNamespace(from, key.text));
    }
  };
  const inNamespace = (from: Expression, name: string): readonly Node[] =>
    namesNamespace(sourceFile, from) ? namespaceMembersNamed(sourceFile, name) : [];
  const access = (from: Expression, name: string, called: boolean): void => {
    const receiver = receiverOf(from);
    add(
      receiver === undefined
        ? anyMembersNamed(sourceFile, name, called)
        : membersNamed(receiver, name),
    );
    add(inNamespace(from, name));
  };
  const visitReceiver = (from: Expression): void => {
    const named = isIdentifier(from) ? declarationNamed(from.text, from) : undefined;
    if (named === undefined || !isClassDeclaration(named)) visit(from);
  };
  const visit = (node: Node): void => {
    if (isExpressionWithTypeArguments(node)) visit(node.expression);
    else if (isTypeNode(node)) return;
    else if (isIdentifier(node)) {
      if (isName(node)) return;
      const named = declarationNamed(node.text, node);
      add(named === undefined ? namespaceMembersNamed(sourceFile, node.text) : [named]);
    } else if (isPropertyAccessExpression(node)) {
      access(node.expression, node.name.text, isCalled(node));
      visitReceiver(node.expression);
    } else if (
      isElementAccessExpression(node) &&
      (isStringLiteral(node.argumentExpression) ||
        isNoSubstitutionTemplateLiteral(node.argumentExpression))
    ) {
      access(node.expression, node.argumentExpression.text, isCalled(node));
      visitReceiver(node.expression);
    } else if (
      isBinaryExpression(node) &&
      node.operatorToken.kind === SyntaxKind.EqualsToken &&
      isIdentifier(node.left)
    )
      visit(node.right);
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
  const made = isConstructorDeclaration(fn) ? fn.parent : fn;
  if (isClassDeclaration(made)) valuesOfNew(made).forEach(visit);
  if (!isClassDeclaration(fn) && fn.body !== undefined) visit(fn.body);
  return references;
}

export function referencesOfUnlowered(
  sourceFile: SourceFile,
  statements: readonly Statement[],
  lowered: ReadonlySet<Node | undefined>,
): readonly ReadonlySet<Node>[] {
  const unlowered = [...new Set(statements.flatMap(functionsOf))].filter((fn) => !lowered.has(fn));
  const pending = unlowered.map((fn) => ({
    fn,
    references: referencesIn(fn, sourceFile),
  }));
  return pending.map(({ references }) => {
    const all = new Set(references);
    for (const reference of all)
      for (const other of pending)
        if (other.fn === reference) for (const n of other.references) all.add(n);
    return all;
  });
}
