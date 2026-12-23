import { SyntaxKind } from 'typescript/ast';
import type {
  BinaryExpression,
  CallExpression,
  Identifier,
  Node,
  PrivateIdentifier,
  SourceFile,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isCallExpression,
  isForStatement,
  isIdentifier,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { untypedListOf } from '../../compiler/ts/lower/expression-array/untyped-list.js';
import { isArrayConstructorExpression } from '../../compiler/ts/lower/array-constructor/form.js';
import { hasOperator } from './erasing-operators.js';

const LOGICAL_BITWISE_OPERATORS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.AmpersandToken,
  SyntaxKind.BarToken,
]);

function collect<T extends Node>(sourceFile: SourceFile, pick: (node: Node) => T | undefined): T[] {
  const out: T[] = [];
  const visit = (node: Node): void => {
    const picked = pick(node);
    if (picked !== undefined) out.push(picked);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export function logicalBitwiseOperations(sourceFile: SourceFile): BinaryExpression[] {
  return collect(sourceFile, (node) =>
    isBinaryExpression(node) && LOGICAL_BITWISE_OPERATORS.has(node.operatorToken.kind)
      ? node
      : undefined,
  );
}

export function reduceCandidates(sourceFile: SourceFile): CallExpression[] {
  return collect(sourceFile, (node) =>
    isCallExpression(node) &&
    isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === 'reduce' &&
    node.typeArguments === undefined &&
    node.arguments.length === 2
      ? node
      : undefined,
  );
}

export function operatorCandidates(sourceFile: SourceFile): Identifier[] {
  return collect(sourceFile, (node) =>
    isVariableDeclaration(node) &&
    isIdentifier(node.name) &&
    node.type === undefined &&
    node.initializer !== undefined &&
    !isForStatement(node.parent.parent) &&
    hasOperator(node.initializer)
      ? node.name
      : undefined,
  );
}

export function fieldCandidates(sourceFile: SourceFile): (Identifier | PrivateIdentifier)[] {
  return collect(sourceFile, (node) =>
    isPropertyDeclaration(node) &&
    (isIdentifier(node.name) || isPrivateIdentifier(node.name)) &&
    node.type === undefined &&
    node.initializer !== undefined
      ? node.name
      : undefined,
  );
}

export function listCandidates(sourceFile: SourceFile): Identifier[] {
  return collect(sourceFile, (node) =>
    isVariableDeclaration(node) &&
    isIdentifier(node.name) &&
    node.type === undefined &&
    node.initializer !== undefined &&
    (untypedListOf(node.initializer, true) !== undefined ||
      isArrayConstructorExpression(node.initializer))
      ? node.name
      : undefined,
  );
}
