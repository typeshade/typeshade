// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { aliasedCall } from './new-object.js';
import { Reader } from './source-types.js';
import { originsOf } from './object-reference/origins.js';
import { bare, writeTargets } from './object-reference/places.js';
import { accessorMayWrite, objectsWrittenBy } from './object-reference/written.js';

export function ownParts(
  body: ts.Node,
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, { readonly from: ts.Expression; readonly element: boolean }> {
  const parts = new Map<string, { from: ts.Expression; element: boolean }>();
  const reader = new Reader(sourceFile);
  const names = (from: ts.Expression, element: boolean): boolean =>
    originsOf(from, sourceFile).some(
      (o) => isOwnPart(o.root, parts, sourceFile) && (element || reader.isObject(o.place)),
    );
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
        if (names(from, element)) {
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

export function isOwnPart(
  e: ts.Expression,
  parts: ReadonlyMap<string, unknown>,
  sourceFile: ts.SourceFile,
): boolean {
  return originsOf(e, sourceFile).some(
    ({ root }) => !ts.isIdentifier(root) || parts.has(root.text),
  );
}

export function methodWritesThis(
  name: string,
  sourceFile: ts.SourceFile,
  receiver?: ts.Expression,
): boolean {
  const owner = receiver === undefined ? undefined : soleClassOf(receiver, name, sourceFile);
  const key = `${owner?.name?.text ?? ''}.${name}`;
  let byName = METHODS.get(sourceFile);
  if (byName === undefined) METHODS.set(sourceFile, (byName = new Map()));
  const cached = byName.get(key);
  if (cached !== undefined) return cached;
  byName.set(key, false);
  let writes = false;
  const visitClass = (n: ts.Node): void => {
    if (ts.isClassDeclaration(n)) {
      for (const m of n.members) {
        if (!ts.isMethodDeclaration(m) || m.body === undefined) continue;
        if (!ts.isIdentifier(m.name) || m.name.text !== name) continue;
        const parts = ownParts(m.body, sourceFile);
        const ownPart = (e: ts.Expression): boolean => isOwnPart(e, parts, sourceFile);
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
          if (objectsWrittenBy(b, sourceFile).some(ownPart)) writes = true;
          ts.forEachChild(b, scan);
        };
        scan(m.body);
      }
    }
    ts.forEachChild(n, visitClass);
  };
  visitClass(owner ?? sourceFile);
  byName.set(key, writes);
  return writes;
}

function soleClassOf(
  receiver: ts.Expression,
  method: string,
  sourceFile: ts.SourceFile,
): ts.ClassDeclaration | undefined {
  const type = new Reader(sourceFile).typeOf(receiver);
  if (type === undefined || !ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName))
    return undefined;
  const name = type.typeName.text;
  const classes = sourceFile.statements.filter(ts.isClassDeclaration);
  const [owner, another] = classes.filter((c) => c.name?.text === name);
  const derived = classes.some((c) =>
    c.heritageClauses?.some((h) => h.types.some((t) => t.expression.getText(sourceFile) === name)),
  );
  if (owner === undefined || another !== undefined || derived) return undefined;
  const declares = owner.members.some(
    (m) => ts.isMethodDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === method,
  );
  return declares ? owner : undefined;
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
        for (const { root, place, whole } of originsOf(from, sourceFile))
          if (ts.isIdentifier(root) && (whole || reader.isObject(place)))
            join(root.text, n.name.text);
      }
      if (ts.isForOfStatement(n) && ts.isVariableDeclarationList(n.initializer)) {
        const d = n.initializer.declarations[0];
        for (const { root } of originsOf(n.expression, sourceFile))
          if (d !== undefined && ts.isIdentifier(d.name) && ts.isIdentifier(root))
            join(root.text, d.name.text);
      }
      ts.forEachChild(n, find);
    };
    find(body);
  }
  return names;
}
