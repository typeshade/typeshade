import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isFunctionLike,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { skipParens } from './paths.js';

const tables = fileRunTable<ReadonlyMap<string, readonly Expression[]>>();

function callsByName(sourceFile: SourceFile): ReadonlyMap<string, readonly Expression[]> {
  let calls = tables.get(sourceFile);
  if (calls !== undefined) return calls;
  const found = new Map<string, Expression[]>();
  const add = (name: string, at: Expression): void => {
    found.set(name, [...(found.get(name) ?? []), at]);
  };
  const visit = (n: Node): void => {
    if (isCallExpression(n)) {
      const callee = skipParens(n.expression);
      if (isIdentifier(callee)) add(callee.text, n);
      else if (isPropertyAccessExpression(callee)) add(`.${callee.name.text}`, n);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  tables.set(sourceFile, (calls = found));
  return calls;
}

export const isResult = (up: Node, at: Node): boolean =>
  isReturnStatement(up) || (isArrowFunction(up) && up.body === at);

const isMember = (fn: Node): boolean =>
  isMethodDeclaration(fn) || isPropertyDeclaration(fn.parent) || isPropertyAssignment(fn.parent);

function nameOfFunction(fn: Node): string | undefined {
  let named: Node = fn;
  if (!isMethodDeclaration(fn) && (fn as { readonly name?: Node }).name === undefined)
    named = fn.parent;
  const name = (named as { readonly name?: Node }).name;
  return name === undefined ? undefined : (name as { readonly text?: string }).text;
}

export function callsOfOwner(
  result: Node,
  sourceFile: SourceFile,
  seen: Set<string>,
): readonly Expression[] {
  let owner = result;
  while (!isFunctionLike(owner)) owner = owner.parent;
  const written = nameOfFunction(owner);
  const name = written !== undefined && isMember(owner) ? `.${written}` : written;
  if (name === undefined || seen.has(name)) return [];
  seen.add(name);
  return callsByName(sourceFile).get(name) ?? [];
}
