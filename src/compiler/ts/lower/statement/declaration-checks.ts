import { ts } from '../../api/index.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { unwrapParens } from './roots.js';
import { staticThisClass } from '../../class-names/static-this.js';

export function builtThisType(
  annotated: ShaderType,
  decl: ts.VariableDeclaration,
  scope: LoweringScope,
): ShaderType {
  const init = decl.initializer !== undefined ? unwrapParens(decl.initializer) : undefined;
  if (
    annotated.kind !== 'struct' ||
    init === undefined ||
    !ts.isNewExpression(init) ||
    init.expression.kind !== ts.SyntaxKind.ThisKeyword
  ) {
    return annotated;
  }
  const lexical = staticThisClass(init.expression)?.name?.text;
  const runsFor = scope.staticClass();
  return lexical === annotated.name && runsFor !== undefined && runsFor !== lexical
    ? { kind: 'struct', name: runsFor }
    : annotated;
}

export function redeclaresVar(decl: ts.VariableDeclaration, name: string): boolean {
  const fn = ts.findAncestor(decl.parent, ts.isFunctionLike);
  if (fn === undefined) return false;
  if (fn.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === name)) return true;
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found || node.pos >= decl.pos || ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      ts.isVariableDeclarationList(node.parent) &&
      (node.parent.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)) === 0
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(fn, visit);
  return found;
}
