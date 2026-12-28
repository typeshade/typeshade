import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isCallExpression,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { skipParens } from './paths.js';

const isFresh = (e: Expression, functions: ReadonlyMap<string, unknown>): boolean => {
  const x = skipParens(e);
  if (isArrayLiteralExpression(x)) return true;
  if (!isCallExpression(x) || !isIdentifier(x.expression)) return false;
  return /^(array|(vec|mat)\d\w*)$/.test(x.expression.text) && !functions.has(x.expression.text);
};

const isModuleLevel = (declaration: Node): boolean =>
  isSourceFile(declaration.parent.parent.parent);

export function ownLists(
  sourceFile: SourceFile,
  functions: ReadonlyMap<string, unknown>,
): ReadonlySet<string> {
  const own = new Set<string>();
  const shared = new Set<string>();
  const called = new Set<string>();
  const ofFunction: (readonly [string, string])[] = [];
  const declared = (name: Node, fresh: boolean): void => {
    if (isIdentifier(name)) (fresh ? own : shared).add(name.text);
  };
  const visit = (n: Node): void => {
    if (isIdentifier(n)) {
      const up = n.parent;
      if (isVariableDeclaration(up) && up.name === n) {
        declared(
          n,
          up.initializer === undefined ? isModuleLevel(up) : isFresh(up.initializer, functions),
        );
      } else if (isParameterDeclaration(up) && up.name === n) {
        const fn = up.parent;
        const name = isFunctionDeclaration(fn) ? fn.name : undefined;
        declared(n, name !== undefined);
        if (name !== undefined) ofFunction.push([n.text, name.text]);
      } else if (isFunctionDeclaration(up) && up.name === n) {
        return;
      } else if (
        !(
          (isElementAccessExpression(up) || isPropertyAccessExpression(up)) &&
          up.expression === n
        ) &&
        !(isPropertyAccessExpression(up) && up.name === n) &&
        !(isForOfStatement(up) && up.expression === n)
      ) {
        shared.add(n.text);
        called.add(n.text);
      }
      return;
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  for (const [name, fn] of ofFunction) if (called.has(fn)) shared.add(name);
  for (const name of shared) own.delete(name);
  return own;
}
