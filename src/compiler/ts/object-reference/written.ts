// Implements: Rule 7.10, Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { methodWritesThis, readRunsAWrite } from '../object-reference.js';
import { isPropertyName, Reader } from '../source-types.js';
import { callbackWritesArray } from './callback-writes.js';
import { originsOf, readsOf, type Declared } from './origins.js';
import { calleesOf, type Call } from './callees.js';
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
  if (!ts.isCallExpression(n) && !ts.isNewExpression(n)) return [];
  const out: ts.Expression[] = [];
  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
    const method = n.expression.name.text;
    if (
      ARRAY_MUTATORS.has(method) ||
      methodWritesThis(method, sourceFile, n.expression.expression) ||
      callbackWritesArray(n, sourceFile)
    )
      out.push(n.expression.expression);
  }
  return [...out, ...(n.arguments ?? []).filter((_, i) => writesArgument(n, i, sourceFile))];
}

export function writesArgument(call: Call, index: number, sourceFile: ts.SourceFile): boolean {
  return calleesOf(call).some((callee) => {
    const q = callee.parameters[index];
    return q !== undefined && takesThePlace(q, sourceFile);
  });
}

function onlyHandsOn(n: ts.Node, sourceFile: ts.SourceFile): boolean {
  if (ts.isNewExpression(n)) return true;
  if (!ts.isCallExpression(n)) return false;
  const { expression } = n;
  if (ts.isPropertyAccessExpression(expression)) {
    if (callbackWritesArray(n, sourceFile)) return true;
    if (
      ARRAY_MUTATORS.has(expression.name.text) ||
      methodWritesThis(expression.name.text, sourceFile, expression.expression)
    )
      return false;
  }
  return !calleesOf(n).some(isOfTheFile);
}

type WithBody = ts.SignatureDeclaration & { readonly body?: ts.Node | undefined };

export function isOfTheFile(fn: WithBody): boolean {
  return (
    ts.isFunctionDeclaration(fn) &&
    fn.body !== undefined &&
    fn.typeParameters === undefined &&
    (ts.isSourceFile(fn.parent) || ts.isModuleBlock(fn.parent))
  );
}

const isUntypedArgument = (p: ts.ParameterDeclaration): boolean =>
  p.type === undefined && (ts.isArrowFunction(p.parent) || ts.isFunctionExpression(p.parent));

const takesWhatItHandsOn = (fn: WithBody): boolean =>
  fn.body !== undefined &&
  (ts.isFunctionDeclaration(fn) ||
    ts.isMethodDeclaration(fn) ||
    ts.isConstructorDeclaration(fn) ||
    ts.isArrowFunction(fn) ||
    ts.isFunctionExpression(fn));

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
  const fn: WithBody = p.parent;
  if (
    !(isOfTheFile(fn) || takesWhatItHandsOn(fn)) ||
    !ts.isIdentifier(p.name) ||
    !(isUntypedArgument(p) || writesAnObject(p.type, sourceFile)) ||
    READING.has(p)
  )
    return false;
  READING.add(p);
  const w = objectWrites(p.name.text, p, fn.body!, sourceFile);
  READING.delete(p);
  const written =
    w.members.length > 0 &&
    w.wholeAt.length === 0 &&
    (isOfTheFile(fn) || w.members.every((n) => onlyHandsOn(n, sourceFile)));
  WRITTEN.set(p, written);
  return written;
}

export function referenceOf(
  p: ts.ParameterDeclaration,
  sourceFile: ts.SourceFile = p.getSourceFile(),
): 'inout' | undefined {
  return isWrittenObjectParameter(p, sourceFile) ? 'inout' : undefined;
}
