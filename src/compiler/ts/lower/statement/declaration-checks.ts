import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Node, VariableDeclaration } from 'typescript/ast';
import {
  findAncestor,
  isClassLikeDeclaration,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { unwrapParens } from './roots.js';
import { staticThisClass } from '../../class-names/static-this.js';
import { isCodeSignature } from '../../syntax/code-signature.js';

export function builtThisType(
  annotated: ShaderType,
  decl: VariableDeclaration,
  scope: LoweringScope,
): ShaderType {
  const init = decl.initializer !== undefined ? unwrapParens(decl.initializer) : undefined;
  if (
    annotated.kind !== 'struct' ||
    init === undefined ||
    !isNewExpression(init) ||
    init.expression.kind !== SyntaxKind.ThisKeyword
  ) {
    return annotated;
  }
  const lexical = staticThisClass(init.expression)?.name?.text;
  const runsFor = scope.staticClass();
  return lexical === annotated.name && runsFor !== undefined && runsFor !== lexical
    ? { kind: 'struct', name: runsFor }
    : annotated;
}

export function redeclaresVar(decl: VariableDeclaration, name: string): boolean {
  const fn = findAncestor(decl.parent, isCodeSignature);
  if (fn === undefined) return false;
  if (fn.parameters.some((p) => isIdentifier(p.name) && p.name.text === name)) return true;
  let found = false;
  const visit = (node: Node): void => {
    if (found || node.pos >= decl.pos || isFunctionLike(node) || isClassLikeDeclaration(node))
      return;
    if (
      isVariableDeclaration(node) &&
      isIdentifier(node.name) &&
      node.name.text === name &&
      isVariableDeclarationList(node.parent) &&
      (node.parent.flags & (NodeFlags.Let | NodeFlags.Const)) === 0
    ) {
      found = true;
      return;
    }
    node.forEachChild(visit);
  };
  fn.forEachChild(visit);
  return found;
}
