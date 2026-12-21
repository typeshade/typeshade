import { SyntaxKind } from 'typescript/ast';
import type { Declaration, ExclamationToken, Node, QuestionToken, TypeNode } from 'typescript/ast';
import type { NodeHandle, Symbol } from 'typescript/sync';

type WithPostfix = { readonly postfixToken?: QuestionToken | ExclamationToken };
type WithQuestion = { readonly questionToken?: QuestionToken };
type WithExclamation = { readonly exclamationToken?: ExclamationToken };

export function questionTokenOf(node: Node): QuestionToken | undefined {
  const postfix = (node as Node & WithPostfix).postfixToken;
  if (postfix !== undefined)
    return postfix.kind === SyntaxKind.QuestionToken ? (postfix as QuestionToken) : undefined;
  return (node as Node & WithQuestion).questionToken;
}

export function exclamationTokenOf(node: Node): ExclamationToken | undefined {
  const postfix = (node as Node & WithPostfix).postfixToken;
  if (postfix !== undefined)
    return postfix.kind === SyntaxKind.ExclamationToken ? (postfix as ExclamationToken) : undefined;
  return (node as Node & WithExclamation).exclamationToken;
}

export function typeParameterDefault(node: {
  readonly defaultType?: TypeNode;
}): TypeNode | undefined {
  return node.defaultType;
}

export function resolveHandle<T extends Node>(handle: NodeHandle<T>): T | undefined {
  return handle.resolve();
}

export function declarationsOf(symbol: Symbol): readonly Declaration[] {
  return symbol.declarations.flatMap((handle) => resolveHandle(handle) ?? []);
}

export function valueDeclarationOf(symbol: Symbol): Declaration | undefined {
  const handle = symbol.valueDeclaration;
  return handle === undefined ? undefined : resolveHandle(handle);
}
