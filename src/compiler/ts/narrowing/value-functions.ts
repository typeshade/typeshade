import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { skipParens } from './paths.js';

const VALUE = /^(f32|f64|i32|u32|bool|boolean|number|void|(vec|mat)\d\w*)$/;

const tables = fileRunTable<ReadonlySet<string>>();

function functionsOfObjects(sourceFile: SourceFile): ReadonlySet<string> {
  const out = new Set<string>();
  const visit = (n: Node): void => {
    if (
      isFunctionDeclaration(n) ||
      isMethodDeclaration(n) ||
      isArrowFunction(n) ||
      isFunctionExpression(n)
    ) {
      const named = isArrowFunction(n) || isFunctionExpression(n) ? n.parent : n;
      const name = (named as { readonly name?: Node }).name;
      const type = n.type?.getText(sourceFile);
      if (name !== undefined && (type === undefined || !VALUE.test(type)))
        out.add((name as { readonly text?: string }).text ?? name.getText(sourceFile));
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

export function mayGiveAnObject(callee: Expression, sourceFile: SourceFile): boolean {
  let names = tables.get(sourceFile);
  if (names === undefined) tables.set(sourceFile, (names = functionsOfObjects(sourceFile)));
  const x = skipParens(callee);
  if (x.kind === SyntaxKind.SuperKeyword) return false;
  if (isIdentifier(x)) return names.has(x.text);
  return !isPropertyAccessExpression(x) || names.has(x.name.text);
}
