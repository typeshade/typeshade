import type {
  ArrowFunction,
  CallExpression,
  FunctionExpression,
  NewExpression,
  Node,
  NodeArray,
  SourceFile,
} from 'typescript/ast';
import { findNextToken, findPrecedingToken, SyntaxKind } from 'typescript/ast';
import {
  isArrowFunction,
  isBlock,
  isCallExpression,
  isExpressionWithTypeArguments,
  isFunctionExpression,
  isIdentifier,
  isNewExpression,
  isPropertyAccessExpression,
  isSourceFile,
  isTypeReferenceNode,
  isQualifiedName,
} from 'typescript/ast/is';

export type Invocation = CallExpression | NewExpression;

export interface ArgumentsAt {
  readonly kind: 'arguments';
  readonly invocation: Invocation;
  readonly argumentIndex: number;
  readonly argumentCount: number;
}

export interface TypeArgumentsAt {
  readonly kind: 'typeArguments';
  readonly owner: Node;
  readonly called: Node;
  readonly argumentIndex: number;
  readonly argumentCount: number;
}

export interface ContextualParametersAt {
  readonly kind: 'contextual';
  readonly function: ArrowFunction | FunctionExpression;
  readonly argumentIndex: number;
}

export type ArgumentListAt = ArgumentsAt | TypeArgumentsAt | ContextualParametersAt;

type TypeArgumentOwner = Invocation | Node;

function nameBeforeTypeArguments(owner: TypeArgumentOwner): Node | undefined {
  const name = isTypeReferenceNode(owner)
    ? owner.typeName
    : isCallExpression(owner) || isNewExpression(owner) || isExpressionWithTypeArguments(owner)
      ? owner.expression
      : undefined;
  if (name === undefined) return undefined;
  if (isPropertyAccessExpression(name) || isQualifiedName(name)) {
    return isPropertyAccessExpression(name) ? name.name : name.right;
  }
  return isIdentifier(name) ? name : undefined;
}

function commasBefore(
  list: NodeArray<Node>,
  owner: Node,
  sourceFile: SourceFile,
  offset: number,
): number {
  return list.filter((element) => {
    const next = findNextToken(element, owner, sourceFile);
    return next?.kind === SyntaxKind.CommaToken && next.getEnd() <= offset;
  }).length;
}

function countOf(list: NodeArray<Node> | undefined): number {
  return (list?.length ?? 0) + (list?.hasTrailingComma ? 1 : 0);
}

function within(list: NodeArray<Node>, token: Node): boolean {
  return list.pos <= token.pos && token.getEnd() <= list.end;
}

function typeArgumentsOf(owner: Node): NodeArray<Node> | undefined {
  return isTypeReferenceNode(owner) ||
    isExpressionWithTypeArguments(owner) ||
    isCallExpression(owner) ||
    isNewExpression(owner)
    ? owner.typeArguments
    : undefined;
}

function listAround(
  owner: Node,
  token: Node,
  sourceFile: SourceFile,
  offset: number,
): ArgumentListAt | undefined {
  if (
    (token.kind === SyntaxKind.OpenParenToken || token.kind === SyntaxKind.CommaToken) &&
    (isArrowFunction(owner) || isFunctionExpression(owner))
  ) {
    return {
      kind: 'contextual',
      function: owner,
      argumentIndex: commasBefore(owner.parameters, owner, sourceFile, offset),
    };
  }
  const typeArguments = typeArgumentsOf(owner);
  const called = nameBeforeTypeArguments(owner);
  if (
    typeArguments !== undefined &&
    called !== undefined &&
    (within(typeArguments, token) ||
      (token.kind === SyntaxKind.LessThanToken && token.pos < typeArguments.pos + 1))
  ) {
    return {
      kind: 'typeArguments',
      owner,
      called,
      argumentIndex:
        token.kind === SyntaxKind.LessThanToken
          ? 0
          : commasBefore(typeArguments, owner, sourceFile, offset),
      argumentCount: countOf(typeArguments),
    };
  }
  if (!isCallExpression(owner) && !isNewExpression(owner)) return undefined;
  const written = owner.arguments;
  const argumentCount = countOf(written);
  if (token.kind === SyntaxKind.OpenParenToken) {
    return {
      kind: 'arguments',
      invocation: owner,
      argumentIndex: 0,
      argumentCount,
    };
  }
  if (written !== undefined && within(written, token)) {
    return {
      kind: 'arguments',
      invocation: owner,
      argumentIndex: commasBefore(written, owner, sourceFile, offset),
      argumentCount,
    };
  }
  return undefined;
}

export function argumentListAt(sourceFile: SourceFile, offset: number): ArgumentListAt | undefined {
  for (
    let node = findPrecedingToken(sourceFile, offset);
    node !== undefined && !isSourceFile(node) && !isBlock(node);
    node = node.parent
  ) {
    const found = listAround(node.parent, node, sourceFile, offset);
    if (found !== undefined) return found;
  }
  return undefined;
}
