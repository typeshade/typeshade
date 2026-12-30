// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  Expression,
  FunctionExpression,
  Identifier,
  Node,
  PropertyAccessExpression,
  SourceFile,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isForOfStatement,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { functionHeldBy } from './class-names/method-shape.js';
import { aliasedCall } from './new-object.js';
import { isPropertyName, Reader } from './source-types.js';
import { originsOf } from './object-reference/origins.js';
import { bare, writeTargets } from './object-reference/places.js';
import { mayReach, mayRun, type Running } from './object-reference/members.js';
import { objectsWrittenBy } from './object-reference/written.js';
import { nodeRunTable } from './source-file/run-state.js';
import { isCodeSignature } from './syntax/code-signature.js';

export function ownParts(
  body: Node,
  sourceFile: SourceFile,
): ReadonlyMap<string, { readonly from: Expression; readonly element: boolean }> {
  const parts = new Map<string, { from: Expression; element: boolean }>();
  const reader = new Reader(sourceFile);
  const names = (from: Expression, element: Expression | undefined): boolean =>
    originsOf(from, sourceFile).some(
      (o) => isOwnPart(o.root, parts, sourceFile) && reader.isObject(element ?? o.place),
    );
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
        if (names(from, element ? into : undefined)) {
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

export function isOwnPart(
  e: Expression,
  parts: ReadonlyMap<string, unknown>,
  sourceFile: SourceFile,
): boolean {
  return originsOf(e, sourceFile).some(({ root }) => !isIdentifier(root) || parts.has(root.text));
}

export function methodWritesThis(
  name: string,
  sourceFile: SourceFile,
  receiver: Expression,
): boolean {
  const { running, fields } = mayReach(receiver, name, 'method', new Reader(sourceFile));
  const held = fields.map(functionHeldBy).filter((fn) => fn !== undefined);
  return [...running, ...held].some(writesThis);
}

export function readRunsAWrite(n: PropertyAccessExpression, sourceFile: SourceFile): boolean {
  if (isCallExpression(n.parent) && n.parent.expression === n) return false;
  const reader = new Reader(sourceFile);
  return runsItsGetter(n) && mayRun(n.expression, n.name.text, 'get', reader).some(writesThis);
}

export function accessorWrites(n: PropertyAccessExpression, sourceFile: SourceFile): boolean {
  if (readRunsAWrite(n, sourceFile)) return true;
  const reader = new Reader(sourceFile);
  return runsItsSetter(n) && mayRun(n.expression, n.name.text, 'set', reader).some(writesThis);
}

function assignmentAround(n: Expression): Node {
  let at: Node = n.parent;
  while (bareParent(at) || isArrayLiteralExpression(at)) at = at.parent;
  return at;
}

const bareParent = (n: Node): boolean =>
  isParenthesizedExpression(n) || isNonNullExpression(n) || isAsExpression(n);

export const runsItsSetter = (n: Expression): boolean =>
  writeTargets(assignmentAround(n)).some((t) => bare(t) === n);

export function runsItsGetter(n: Expression): boolean {
  const at = assignmentAround(n);
  const isSet = isBinaryExpression(at) && at.operatorToken.kind === SyntaxKind.EqualsToken;
  return !(isSet && runsItsSetter(n));
}

type RunsOnThis = Running | ArrowFunction | FunctionExpression;

const WRITES = nodeRunTable<RunsOnThis, boolean>();

function writesThis(m: RunsOnThis): boolean {
  const known = WRITES.get(m);
  if (known !== undefined || m.body === undefined) return known === true;
  WRITES.set(m, false);
  const body = m.body;
  const sourceFile = m.getSourceFile();
  const parts = ownParts(body, sourceFile);
  const ownPart = (e: Expression): boolean => isOwnPart(e, parts, sourceFile);
  const writes = (b: Node): boolean =>
    (b === body || !isCodeSignature(b) || isArrowFunction(b)) &&
    (writeTargets(b).some(ownPart) ||
      objectsWrittenBy(b, sourceFile).some(ownPart) ||
      b.forEachChild(writes) === true);
  const found = writes(body);
  WRITES.set(m, found);
  return found;
}

export function namesOfOneObject(
  name: Identifier,
  body: Node,
  sourceFile: SourceFile,
): (id: Identifier) => boolean {
  const reader = new Reader(sourceFile);
  const declared = (id: Identifier): Node | string => reader.declOf(id.text, id) ?? id.text;
  const names = new Set([declared(name)]);
  for (let grew = true; grew;) {
    grew = false;
    const join = (a: Node | string, b: Node | string): void => {
      if (names.has(a) === names.has(b)) return;
      names.add(a);
      names.add(b);
      grew = true;
    };
    const find = (n: Node): void => {
      if (isVariableDeclaration(n) && isIdentifier(n.name) && n.initializer !== undefined) {
        const init = bare(n.initializer);
        const from = aliasedCall(n)?.argument ?? init;
        for (const { root, place, whole } of originsOf(from, sourceFile))
          if (isIdentifier(root) && (whole || reader.isObject(place))) join(declared(root), n);
      }
      if (isForOfStatement(n) && isVariableDeclarationList(n.initializer)) {
        const d = n.initializer.declarations[0];
        for (const { root } of originsOf(n.expression, sourceFile))
          if (d !== undefined && isIdentifier(d.name) && isIdentifier(root))
            join(declared(root), d);
      }
      n.forEachChild(find);
    };
    find(body);
  }
  return (id) => !isPropertyName(id) && names.has(declared(id));
}
