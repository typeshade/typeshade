import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  FunctionDeclaration,
  NewExpression,
  Node,
  SourceFile,
} from 'typescript/ast';
import { isFunctionDeclaration, isIdentifier } from 'typescript/ast/is';
import { declarationOf } from '../lower/closures.js';
import { declaredCallIn } from '../module-names.js';

export const isHostDeclaration = (
  node: Node,
): node is FunctionDeclaration & { readonly body: undefined } =>
  isFunctionDeclaration(node) &&
  node.body === undefined &&
  (node.modifiers?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false);

export function callsHostDeclaration(call: CallExpression | NewExpression): boolean {
  const callee = call.expression;
  if (!isIdentifier(callee)) return false;
  const declared = declarationOf(callee);
  return declared !== undefined && isHostDeclaration(declared);
}

export function callsHostIn(init: Node, sourceFile: SourceFile): boolean {
  const call = declaredCallIn(init, sourceFile);
  return call !== undefined && callsHostDeclaration(call);
}
