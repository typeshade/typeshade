// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { aliasedCall } from './new-object.js';
import { Reader } from './source-types.js';
import { ARRAY_MUTATORS, bare, rootOf, writeTargets } from './object-reference/places.js';
import { fileFunction } from './object-reference/file-function.js';
import { takesThePlace, accessorMayWrite } from './object-reference/written.js';

export function ownParts(
  body: ts.Node,
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, { readonly from: ts.Expression; readonly element: boolean }> {
  const parts = new Map<string, { from: ts.Expression; element: boolean }>();
  const reader = new Reader(sourceFile);
  const rooted = (e: ts.Expression): boolean => {
    let at = bare(e);
    while (ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at))
      at = bare(at.expression);
    return (
      at.kind === ts.SyntaxKind.ThisKeyword ||
      at.kind === ts.SyntaxKind.SuperKeyword ||
      (ts.isIdentifier(at) && parts.has(at.text))
    );
  };
  for (let grew = true; grew;) {
    grew = false;
    const find = (b: ts.Node): void => {
      let from: ts.Expression | undefined;
      let into: ts.Identifier | undefined;
      let element = false;
      if (ts.isVariableDeclaration(b) && ts.isIdentifier(b.name) && b.initializer) {
        from = b.initializer;
        into = b.name;
      } else if (
        ts.isForOfStatement(b) &&
        ts.isVariableDeclarationList(b.initializer) &&
        ts.isIdentifier(b.initializer.declarations[0]!.name)
      ) {
        from = b.expression;
        into = b.initializer.declarations[0]!.name as ts.Identifier;
        element = true;
      }
      if (from !== undefined && into !== undefined && !parts.has(into.text)) {
        if (rooted(from) && (element || reader.isObject(from))) {
          parts.set(into.text, { from, element });
          grew = true;
        }
      }
      ts.forEachChild(b, find);
    };
    find(body);
  }
  return parts;
}

export function methodWritesThis(name: string, sourceFile: ts.SourceFile): boolean {
  let byName = METHODS.get(sourceFile);
  if (byName === undefined) METHODS.set(sourceFile, (byName = new Map()));
  const cached = byName.get(name);
  if (cached !== undefined) return cached;
  byName.set(name, false);
  let writes = false;
  const visitClass = (n: ts.Node): void => {
    if (ts.isClassDeclaration(n)) {
      for (const m of n.members) {
        if (!ts.isMethodDeclaration(m) || m.body === undefined) continue;
        if (!ts.isIdentifier(m.name) || m.name.text !== name) continue;
        const parts = ownParts(m.body, sourceFile);
        const ownPart = (e: ts.Expression): boolean => {
          let at = bare(e);
          while (ts.isPropertyAccessExpression(at) || ts.isElementAccessExpression(at))
            at = bare(at.expression);
          return (
            at.kind === ts.SyntaxKind.ThisKeyword ||
            at.kind === ts.SyntaxKind.SuperKeyword ||
            (ts.isIdentifier(at) && parts.has(at.text))
          );
        };
        const scan = (b: ts.Node): void => {
          if (writes || (b !== m.body && ts.isFunctionLike(b) && !ts.isArrowFunction(b))) return;
          if (writeTargets(b).some((target) => ownPart(target))) writes = true;
          if (
            ts.isPropertyAccessExpression(b) &&
            !(ts.isCallExpression(b.parent) && b.parent.expression === b) &&
            ownPart(b.expression) &&
            accessorMayWrite(b.name.text, sourceFile)
          )
            writes = true;
          if (ts.isCallExpression(b) && ts.isPropertyAccessExpression(b.expression)) {
            const method = b.expression.name.text;
            if (
              ownPart(b.expression.expression) &&
              (ARRAY_MUTATORS.has(method) || methodWritesThis(method, sourceFile))
            )
              writes = true;
          }
          if (ts.isCallExpression(b)) {
            const callee = fileFunction(b, sourceFile);
            if (callee !== undefined) {
              b.arguments.forEach((a, i) => {
                const q = callee.parameters[i];
                if (q !== undefined && ownPart(a) && takesThePlace(q, sourceFile)) writes = true;
              });
            }
          }
          ts.forEachChild(b, scan);
        };
        scan(m.body);
      }
    }
    ts.forEachChild(n, visitClass);
  };
  visitClass(sourceFile);
  byName.set(name, writes);
  return writes;
}

const METHODS = new WeakMap<ts.SourceFile, Map<string, boolean>>();

export function namesOfOneObject(
  name: string,
  body: ts.Node,
  sourceFile: ts.SourceFile,
): Set<string> {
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
    const find = (n: ts.Node): void => {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer !== undefined) {
        const init = bare(n.initializer);
        const from = aliasedCall(n, sourceFile)?.argument ?? init;
        const root = rootOf(from);
        if (root !== undefined && (root.whole || reader.isObject(from)))
          join(root.name.text, n.name.text);
      }
      if (ts.isForOfStatement(n) && ts.isVariableDeclarationList(n.initializer)) {
        const d = n.initializer.declarations[0];
        const root = rootOf(n.expression);
        if (d !== undefined && ts.isIdentifier(d.name) && root !== undefined)
          join(root.name.text, d.name.text);
      }
      ts.forEachChild(n, find);
    };
    find(body);
  }
  return names;
}
