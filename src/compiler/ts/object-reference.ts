// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isCallExpression,
  isClassDeclaration,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionLike,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { aliasedCall } from './new-object.js';
import { Reader } from './source-types.js';
import {
  ARRAY_MUTATORS,
  bare,
  fileFunction,
  rootOf,
  writeTargets,
} from './object-reference/places.js';
import { takesThePlace, accessorMayWrite } from './object-reference/written.js';
import { fileRunTable } from './source-file/run-state.js';

export function ownParts(
  body: Node,
  sourceFile: SourceFile,
): ReadonlyMap<string, { readonly from: Expression; readonly element: boolean }> {
  const parts = new Map<string, { from: Expression; element: boolean }>();
  const reader = new Reader(sourceFile);
  const rooted = (e: Expression): boolean => {
    let at = bare(e);
    while (isPropertyAccessExpression(at) || isElementAccessExpression(at))
      at = bare(at.expression);
    return (
      at.kind === SyntaxKind.ThisKeyword ||
      at.kind === SyntaxKind.SuperKeyword ||
      (isIdentifier(at) && parts.has(at.text))
    );
  };
  for (let grew = true; grew;) {
    grew = false;
    const find = (b: Node): void => {
      let from: Expression | undefined;
      let into: Identifier | undefined;
      let element = false;
      if (isVariableDeclaration(b) && isIdentifier(b.name) && b.initializer) {
        from = b.initializer;
        into = b.name;
      } else if (
        isForOfStatement(b) &&
        isVariableDeclarationList(b.initializer) &&
        isIdentifier(b.initializer.declarations[0]!.name)
      ) {
        from = b.expression;
        into = b.initializer.declarations[0]!.name as Identifier;
        element = true;
      }
      if (from !== undefined && into !== undefined && !parts.has(into.text)) {
        if (rooted(from) && (element || reader.isObject(from))) {
          parts.set(into.text, { from, element });
          grew = true;
        }
      }
      b.forEachChild(find);
    };
    find(body);
  }
  return parts;
}

export function methodWritesThis(name: string, sourceFile: SourceFile): boolean {
  let byName = METHODS.get(sourceFile);
  if (byName === undefined) METHODS.set(sourceFile, (byName = new Map()));
  const cached = byName.get(name);
  if (cached !== undefined) return cached;
  byName.set(name, false);
  let writes = false;
  const visitClass = (n: Node): void => {
    if (isClassDeclaration(n)) {
      for (const m of n.members) {
        if (!isMethodDeclaration(m) || m.body === undefined) continue;
        if (!isIdentifier(m.name) || m.name.text !== name) continue;
        const parts = ownParts(m.body, sourceFile);
        const ownPart = (e: Expression): boolean => {
          let at = bare(e);
          while (isPropertyAccessExpression(at) || isElementAccessExpression(at))
            at = bare(at.expression);
          return (
            at.kind === SyntaxKind.ThisKeyword ||
            at.kind === SyntaxKind.SuperKeyword ||
            (isIdentifier(at) && parts.has(at.text))
          );
        };
        const scan = (b: Node): void => {
          if (writes || (b !== m.body && isFunctionLike(b) && !isArrowFunction(b))) return;
          if (writeTargets(b).some((target) => ownPart(target))) writes = true;
          if (
            isPropertyAccessExpression(b) &&
            !(isCallExpression(b.parent) && b.parent.expression === b) &&
            ownPart(b.expression) &&
            accessorMayWrite(b.name.text, sourceFile)
          )
            writes = true;
          if (isCallExpression(b) && isPropertyAccessExpression(b.expression)) {
            const method = b.expression.name.text;
            if (
              ownPart(b.expression.expression) &&
              (ARRAY_MUTATORS.has(method) || methodWritesThis(method, sourceFile))
            )
              writes = true;
          }
          if (isCallExpression(b)) {
            const callee = fileFunction(b, sourceFile);
            if (callee !== undefined) {
              b.arguments.forEach((a, i) => {
                const q = callee.parameters[i];
                if (q !== undefined && ownPart(a) && takesThePlace(q, sourceFile)) writes = true;
              });
            }
          }
          b.forEachChild(scan);
        };
        scan(m.body);
      }
    }
    n.forEachChild(visitClass);
  };
  visitClass(sourceFile);
  byName.set(name, writes);
  return writes;
}

const METHODS = fileRunTable<Map<string, boolean>>();

export function namesOfOneObject(name: string, body: Node, sourceFile: SourceFile): Set<string> {
  const names = new Set([name]);
  const reader = new Reader(sourceFile);
  for (let grew = true; grew;) {
    grew = false;
    const join = (a: string, b: string): void => {
      if (names.has(a) === names.has(b)) return;
      names.add(a);
      names.add(b);
      grew = true;
    };
    const find = (n: Node): void => {
      if (isVariableDeclaration(n) && isIdentifier(n.name) && n.initializer !== undefined) {
        const init = bare(n.initializer);
        const from = aliasedCall(n, sourceFile)?.argument ?? init;
        const root = rootOf(from);
        if (root !== undefined && (root.whole || reader.isObject(from)))
          join(root.name.text, n.name.text);
      }
      if (isForOfStatement(n) && isVariableDeclarationList(n.initializer)) {
        const d = n.initializer.declarations[0];
        const root = rootOf(n.expression);
        if (d !== undefined && isIdentifier(d.name) && root !== undefined)
          join(root.name.text, d.name.text);
      }
      n.forEachChild(find);
    };
    find(body);
  }
  return names;
}
