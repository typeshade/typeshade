// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).

import ts from 'typescript';
import { aliasedCall } from './new-object.js';
import { isPropertyName, Reader } from './source-types.js';
import { originsOf } from './object-reference/origins.js';
import { bare, writeTargets } from './object-reference/places.js';
import { mayRun, type Running } from './object-reference/members.js';
import { objectsWrittenBy } from './object-reference/written.js';

export function ownParts(
  body: ts.Node,
  sourceFile: ts.SourceFile,
): ReadonlyMap<string, { readonly from: ts.Expression; readonly element: boolean }> {
  const parts = new Map<string, { from: ts.Expression; element: boolean }>();
  const reader = new Reader(sourceFile);
  const names = (from: ts.Expression, element: ts.Expression | undefined): boolean =>
    originsOf(from, sourceFile).some(
      (o) => isOwnPart(o.root, parts, sourceFile) && reader.isObject(element ?? o.place),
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
        if (names(from, element ? into : undefined)) {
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
  receiver: ts.Expression,
): boolean {
  return mayRun(receiver, name, 'method', new Reader(sourceFile)).some(writesThis);
}

export function readRunsAWrite(n: ts.PropertyAccessExpression, sourceFile: ts.SourceFile): boolean {
  if (ts.isCallExpression(n.parent) && n.parent.expression === n) return false;
  const reader = new Reader(sourceFile);
  return !isPlainTarget(n) && mayRun(n.expression, n.name.text, 'get', reader).some(writesThis);
}

export function accessorWrites(n: ts.PropertyAccessExpression, sourceFile: ts.SourceFile): boolean {
  if (readRunsAWrite(n, sourceFile)) return true;
  const written = writeTargets(assignmentAround(n)).some((t) => bare(t) === n);
  const reader = new Reader(sourceFile);
  return written && mayRun(n.expression, n.name.text, 'set', reader).some(writesThis);
}

function assignmentAround(n: ts.Expression): ts.Node {
  let at: ts.Node = n.parent;
  while (bareParent(at) || ts.isArrayLiteralExpression(at)) at = at.parent;
  return at;
}

const bareParent = (n: ts.Node): boolean =>
  ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n) || ts.isAsExpression(n);

function isPlainTarget(n: ts.Expression): boolean {
  const at = assignmentAround(n);
  return (
    ts.isBinaryExpression(at) &&
    at.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    writeTargets(at).some((t) => bare(t) === n)
  );
}

const WRITES = new WeakMap<Running, boolean>();

function writesThis(m: Running): boolean {
  const known = WRITES.get(m);
  if (known !== undefined || m.body === undefined) return known === true;
  WRITES.set(m, false);
  const body = m.body;
  const sourceFile = m.getSourceFile();
  const parts = ownParts(body, sourceFile);
  const ownPart = (e: ts.Expression): boolean => isOwnPart(e, parts, sourceFile);
  const writes = (b: ts.Node): boolean =>
    (b === body || !ts.isFunctionLike(b) || ts.isArrowFunction(b)) &&
    (writeTargets(b).some(ownPart) ||
      objectsWrittenBy(b, sourceFile).some(ownPart) ||
      ts.forEachChild(b, writes) === true);
  const found = writes(body);
  WRITES.set(m, found);
  return found;
}

export function namesOfOneObject(
  name: ts.Identifier,
  body: ts.Node,
  sourceFile: ts.SourceFile,
): (id: ts.Identifier) => boolean {
  const reader = new Reader(sourceFile);
  const declared = (id: ts.Identifier): ts.Node | string => reader.declOf(id.text, id) ?? id.text;
  const names = new Set([declared(name)]);
  for (let grew = true; grew;) {
    grew = false;
    const join = (a: ts.Node | string, b: ts.Node | string): void => {
      if (names.has(a) === names.has(b)) return;
      names.add(a);
      names.add(b);
      grew = true;
    };
    const find = (n: ts.Node): void => {
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer !== undefined) {
        const init = bare(n.initializer);
        const from = aliasedCall(n)?.argument ?? init;
        for (const { root, place, whole } of originsOf(from, sourceFile))
          if (ts.isIdentifier(root) && (whole || reader.isObject(place))) join(declared(root), n);
      }
      if (ts.isForOfStatement(n) && ts.isVariableDeclarationList(n.initializer)) {
        const d = n.initializer.declarations[0];
        for (const { root } of originsOf(n.expression, sourceFile))
          if (d !== undefined && ts.isIdentifier(d.name) && ts.isIdentifier(root))
            join(declared(root), d);
      }
      ts.forEachChild(n, find);
    };
    find(body);
  }
  return (id) => !isPropertyName(id) && names.has(declared(id));
}
