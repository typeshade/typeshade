// Implements: Rule 7.10, Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { methodWritesThis } from '../object-reference.js';
import { isPropertyName, Reader } from '../source-types.js';
import { callbackWritesArray } from './callback-writes.js';
import { originsOf, readsOf, type Declared } from './origins.js';
import { ARRAY_MUTATORS, bare, fileFunction, writeTargets, writesAnObject } from './places.js';

export interface MemberWrite {
  readonly at: ts.Node;
  readonly reads: readonly ts.Identifier[];
}

export interface ObjectWrites {
  readonly members: readonly MemberWrite[];
  readonly wholeAt: readonly ts.Node[];
  readonly wholeTargets: ReadonlySet<ts.Node>;
  readonly captured: boolean;
}

export function objectWrites(
  name: string,
  declared: Declared,
  body: ts.Node,
  sourceFile: ts.SourceFile,
): ObjectWrites {
  const reader = new Reader(sourceFile);
  const members: MemberWrite[] = [];
  const wholeAt: ts.Node[] = [];
  const wholeTargets = new Set<ts.Node>();
  let captured = false;
  const names = (id: ts.Identifier): boolean =>
    id.text === name && reader.declOf(name, id) === declared;
  const scan = (n: ts.Node, inner: boolean): void => {
    const within = inner || (n !== body && ts.isFunctionLike(n));
    if (within && ts.isIdentifier(n) && !isPropertyName(n) && names(n)) captured = true;
    const reads: ts.Identifier[] = [];
    for (const target of writeTargets(n)) {
      const place = bare(target);
      if (ts.isIdentifier(place)) {
        if (!names(place)) continue;
        wholeAt.push(n);
        wholeTargets.add(place);
      } else reads.push(...readsBehind(place));
    }
    for (const object of objectsWrittenBy(n, sourceFile)) reads.push(...readsBehind(object));
    if (reads.length > 0) members.push({ at: n, reads });
    ts.forEachChild(n, (c) => scan(c, within));
  };
  const readsBehind = (place: ts.Expression): readonly ts.Identifier[] =>
    originsOf(place, sourceFile).flatMap(({ root }) =>
      ts.isIdentifier(root) ? readsOf(root, name, declared, reader) : [],
    );
  scan(body, false);
  return { members, wholeAt, wholeTargets, captured };
}

export function objectsWrittenBy(n: ts.Node, sourceFile: ts.SourceFile): readonly ts.Expression[] {
  if (!ts.isCallExpression(n)) return [];
  const out: ts.Expression[] = [];
  if (ts.isPropertyAccessExpression(n.expression)) {
    const method = n.expression.name.text;
    if (
      ARRAY_MUTATORS.has(method) ||
      methodWritesThis(method, sourceFile, n.expression.expression) ||
      callbackWritesArray(n, sourceFile)
    )
      out.push(n.expression.expression);
  }
  const callee = fileFunction(n, sourceFile);
  n.arguments.forEach((a, i) => {
    const q = callee?.parameters[i];
    if (q !== undefined && takesThePlace(q, sourceFile)) out.push(a);
  });
  return out;
}

export function takesThePlace(q: ts.ParameterDeclaration, sourceFile: ts.SourceFile): boolean {
  const qualified = (ts.canHaveDecorators(q) ? (ts.getDecorators(q) ?? []) : []).some(
    (d) =>
      ts.isIdentifier(d.expression) &&
      (d.expression.text === 'inout' || d.expression.text === 'out'),
  );
  return qualified || isWrittenObjectParameter(q, sourceFile);
}

const WRITTEN = new WeakMap<ts.ParameterDeclaration, boolean>();

const READING = new Set<ts.ParameterDeclaration>();

export function isWrittenObjectParameter(
  p: ts.ParameterDeclaration,
  sourceFile: ts.SourceFile,
): boolean {
  const known = WRITTEN.get(p);
  if (known !== undefined) return known;
  const fn = p.parent;
  if (
    !ts.isFunctionDeclaration(fn) ||
    fn.body === undefined ||
    fn.typeParameters !== undefined ||
    !ts.isIdentifier(p.name) ||
    !writesAnObject(p.type, sourceFile) ||
    READING.has(p)
  )
    return false;
  READING.add(p);
  const w = objectWrites(p.name.text, p, fn.body, sourceFile);
  READING.delete(p);
  const written = w.members.length > 0 && w.wholeAt.length === 0;
  WRITTEN.set(p, written);
  return written;
}

export function accessorMayWrite(name: string, sourceFile: ts.SourceFile): boolean {
  let byName = ACCESSORS.get(sourceFile);
  if (byName === undefined) ACCESSORS.set(sourceFile, (byName = new Map()));
  const known = byName.get(name);
  if (known !== undefined) return known;
  byName.set(name, false);
  let writes = false;
  const scan = (n: ts.Node): void => {
    if (writes) return;
    if (writeTargets(n).length > 0) writes = true;
    if (
      ts.isCallExpression(n) &&
      (ts.isPropertyAccessExpression(n.expression) || fileFunction(n, sourceFile) !== undefined)
    )
      writes = true;
    ts.forEachChild(n, scan);
  };
  const visit = (n: ts.Node): void => {
    if (
      (ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) &&
      n.body !== undefined &&
      (ts.isIdentifier(n.name) || ts.isPrivateIdentifier(n.name)) &&
      n.name.text === name
    )
      scan(n.body);
    ts.forEachChild(n, visit);
  };
  visit(sourceFile);
  byName.set(name, writes);
  return writes;
}

const ACCESSORS = new WeakMap<ts.SourceFile, Map<string, boolean>>();

export function referenceOf(
  p: ts.ParameterDeclaration,
  sourceFile: ts.SourceFile = p.getSourceFile(),
): 'inout' | undefined {
  return isWrittenObjectParameter(p, sourceFile) ? 'inout' : undefined;
}
