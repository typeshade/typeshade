// Implements: Rule 7.10, Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type { Node, ParameterDeclaration, SourceFile } from 'typescript/ast';
import {
  canHaveDecorators,
  isCallExpression,
  isDecorator,
  isFunctionDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isSetAccessorDeclaration,
} from 'typescript/ast/is';
import { methodWritesThis, namesOfOneObject } from '../object-reference.js';
import {
  writesAnObject,
  rootOf,
  ARRAY_MUTATORS,
  fileFunction,
  writeTargets,
  declaresAgain,
} from './places.js';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';

export function objectWrites(
  name: string,
  body: Node,
  sourceFile: SourceFile,
  at?: Node,
): {
  readonly member: boolean;
  readonly whole: boolean;
  readonly shadowed: boolean;
  readonly memberAt: readonly Node[];
  readonly wholeAt: readonly Node[];
  readonly captured: boolean;
} {
  const names = namesOfOneObject(name, body, sourceFile);
  const memberAt: Node[] = [];
  const wholeAt: Node[] = [];
  let captured = false;
  let home: Node | undefined;
  for (let scope: Node | undefined = at; scope !== undefined; scope = scope.parent) {
    if (declaresAgain(scope, name)) {
      home = scope;
      break;
    }
  }
  if (home === undefined && isFunctionLike(body) && declaresAgain(body, name)) home = body;
  const findHome = (n: Node): void => {
    if (home !== undefined) return;
    if (declaresAgain(n, name)) {
      home = n;
      return;
    }
    n.forEachChild(findHome);
  };
  findHome(body);
  const inBody = (n: Node): boolean => n.getStart() >= body.getStart() && n.end <= body.end;
  const root = home !== undefined && home !== body && inBody(home) ? home : body;
  const scan = (n: Node, inner: boolean): void => {
    if (n !== root && n !== home && declaresAgain(n, name)) return;
    const within = inner || (n !== root && isFunctionLike(n));
    if (within && isIdentifier(n) && n.text === name) captured = true;
    for (const target of writeTargets(n)) {
      const root = rootOf(target);
      if (root !== undefined && names.has(root.name.text)) {
        if (!root.whole) memberAt.push(n);
        else if (root.name.text === name) wholeAt.push(n);
      }
    }
    if (isCallExpression(n)) {
      if (isPropertyAccessExpression(n.expression)) {
        const root = rootOf(n.expression.expression);
        const method = n.expression.name.text;
        if (
          root !== undefined &&
          names.has(root.name.text) &&
          (ARRAY_MUTATORS.has(method) || methodWritesThis(method, sourceFile))
        )
          memberAt.push(n);
      }
      const callee = fileFunction(n, sourceFile);
      if (callee !== undefined) {
        n.arguments.forEach((a, i) => {
          const root = rootOf(a);
          const q = callee.parameters[i];
          if (
            root !== undefined &&
            names.has(root.name.text) &&
            q !== undefined &&
            takesThePlace(q, sourceFile)
          )
            memberAt.push(n);
        });
      }
    }
    n.forEachChild((c) => scan(c, within));
  };
  scan(root, false);
  return {
    member: memberAt.length > 0,
    whole: wholeAt.length > 0,
    shadowed: false,
    memberAt,
    wholeAt,
    captured,
  };
}

export function takesThePlace(q: ParameterDeclaration, sourceFile: SourceFile): boolean {
  const qualified = (canHaveDecorators(q) ? (q.modifiers?.filter(isDecorator) ?? []) : []).some(
    (d) =>
      isIdentifier(d.expression) && (d.expression.text === 'inout' || d.expression.text === 'out'),
  );
  return qualified || isWrittenObjectParameter(q, sourceFile);
}

const WRITTEN = nodeRunTable<ParameterDeclaration, boolean>();

const READING = new Set<ParameterDeclaration>();

export function isWrittenObjectParameter(p: ParameterDeclaration, sourceFile: SourceFile): boolean {
  const known = WRITTEN.get(p);
  if (known !== undefined) return known;
  const fn = p.parent;
  if (
    !isFunctionDeclaration(fn) ||
    fn.body === undefined ||
    fn.typeParameters !== undefined ||
    !isIdentifier(p.name) ||
    !writesAnObject(p.type, sourceFile) ||
    READING.has(p)
  )
    return false;
  READING.add(p);
  const w = objectWrites(p.name.text, fn.body, sourceFile);
  READING.delete(p);
  const written = w.member && !w.whole && !w.shadowed;
  WRITTEN.set(p, written);
  return written;
}

export function accessorMayWrite(name: string, sourceFile: SourceFile): boolean {
  let byName = ACCESSORS.get(sourceFile);
  if (byName === undefined) ACCESSORS.set(sourceFile, (byName = new Map()));
  const known = byName.get(name);
  if (known !== undefined) return known;
  byName.set(name, false);
  let writes = false;
  const scan = (n: Node): void => {
    if (writes) return;
    if (writeTargets(n).length > 0) writes = true;
    if (
      isCallExpression(n) &&
      (isPropertyAccessExpression(n.expression) || fileFunction(n, sourceFile) !== undefined)
    )
      writes = true;
    n.forEachChild(scan);
  };
  const visit = (n: Node): void => {
    if (
      (isGetAccessorDeclaration(n) || isSetAccessorDeclaration(n)) &&
      n.body !== undefined &&
      (isIdentifier(n.name) || isPrivateIdentifier(n.name)) &&
      n.name.text === name
    )
      scan(n.body);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  byName.set(name, writes);
  return writes;
}

const ACCESSORS = fileRunTable<Map<string, boolean>>();

export function referenceOf(
  p: ParameterDeclaration,
  sourceFile: SourceFile = p.getSourceFile(),
): 'inout' | undefined {
  return isWrittenObjectParameter(p, sourceFile) ? 'inout' : undefined;
}
