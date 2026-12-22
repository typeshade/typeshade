// Implements: Rule 7.10, Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { methodWritesThis, readRunsAWrite } from '../object-reference.js';
import { isPropertyName, Reader } from '../source-types.js';
import { callbackWritesArray } from './callback-writes.js';
import { originsOf, readsOf, type Declared } from './origins.js';
import { fileFunction } from './functions.js';
import { ARRAY_MUTATORS, bare, writeTargets, writesAnObject } from './places.js';

export interface ObjectWrites {
  readonly members: readonly ts.Node[];
  readonly wholeAt: readonly ts.Node[];
  readonly captured: boolean;
}

export function objectWrites(
  name: string,
  declared: Declared,
  body: ts.Node,
  sourceFile: ts.SourceFile,
): ObjectWrites {
  const reader = new Reader(sourceFile);
  const members: ts.Node[] = [];
  const wholeAt: ts.Node[] = [];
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
      } else reads.push(...readsBehind(place));
    }
    for (const object of objectsWrittenBy(n, sourceFile)) reads.push(...readsBehind(object));
    if (reads.length > 0) members.push(n);
    ts.forEachChild(n, (c) => scan(c, within));
  };
  const readsBehind = (place: ts.Expression): readonly ts.Identifier[] =>
    originsOf(place, sourceFile).flatMap(({ root }) =>
      ts.isIdentifier(root) ? readsOf(root, name, declared, reader) : [],
    );
  scan(body, false);
  return { members, wholeAt, captured };
}

export function objectsWrittenBy(n: ts.Node, sourceFile: ts.SourceFile): readonly ts.Expression[] {
  if (ts.isPropertyAccessExpression(n)) return readRunsAWrite(n, sourceFile) ? [n.expression] : [];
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
  const callee = fileFunction(n);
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

export function referenceOf(
  p: ts.ParameterDeclaration,
  sourceFile: ts.SourceFile = p.getSourceFile(),
): 'inout' | undefined {
  return isWrittenObjectParameter(p, sourceFile) ? 'inout' : undefined;
}
