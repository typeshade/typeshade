// Implements: Rule 7.10, Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).
import type {
  Expression,
  Identifier,
  Node,
  ParameterDeclaration,
  SignatureDeclaration,
  SourceFile,
} from 'typescript/ast';
import {
  canHaveDecorators,
  isArrowFunction,
  isCallExpression,
  isConstructorDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isNewExpression,
  isPropertyAccessExpression,
  isSourceFile,
} from 'typescript/ast/is';
import { methodWritesThis, readRunsAWrite } from '../object-reference.js';
import { isPropertyName, Reader } from '../source-types.js';
import { callbackWritesArray } from './callback-writes.js';
import { originsOf, readsOf, type Declared } from './origins.js';
import { calleesOf, type Call } from './callees.js';
import { ARRAY_MUTATORS, bare, writeTargets, writesAnObject } from './places.js';
import { isDecorator } from 'typescript/ast/is';
import { nodeRunTable } from '../source-file/run-state.js';
import { isCodeSignature } from '../syntax/code-signature.js';

export interface ObjectWrites {
  readonly members: readonly Node[];
  readonly wholeAt: readonly Node[];
  readonly captured: boolean;
  readonly direct: boolean;
}

export function objectWrites(
  name: string,
  declared: Declared,
  body: Node,
  sourceFile: SourceFile,
): ObjectWrites {
  const reader = new Reader(sourceFile);
  const members: Node[] = [];
  const wholeAt: Node[] = [];
  let captured = false;
  let direct = false;
  const names = (id: Identifier): boolean =>
    id.text === name && reader.declOf(name, id) === declared;
  const scan = (n: Node, inner: boolean): void => {
    const within = inner || (n !== body && isCodeSignature(n));
    if (within && isIdentifier(n) && !isPropertyName(n) && names(n)) captured = true;
    const reads: Identifier[] = [];
    for (const target of writeTargets(n)) {
      const place = bare(target);
      if (isIdentifier(place)) {
        if (!names(place)) continue;
        wholeAt.push(n);
      } else reads.push(...readsBehind(place));
    }
    if (reads.length > 0) direct = true;
    for (const written of writesOf(n, sourceFile)) {
      const behind = readsBehind(written.object);
      if (behind.length > 0 && written.direct) direct = true;
      reads.push(...behind);
    }
    if (reads.length > 0) members.push(n);
    n.forEachChild((c) => scan(c, within));
  };
  const readsBehind = (place: Expression): readonly Identifier[] =>
    originsOf(place, sourceFile).flatMap(({ root }) =>
      isIdentifier(root) ? readsOf(root, name, declared, reader) : [],
    );
  scan(body, false);
  return { members, wholeAt, captured, direct };
}

interface Written {
  readonly object: Expression;
  readonly direct: boolean;
}

export const objectsWrittenBy = (n: Node, sourceFile: SourceFile): readonly Expression[] =>
  writesOf(n, sourceFile).map(({ object }) => object);

function writesOf(n: Node, sourceFile: SourceFile): readonly Written[] {
  if (isPropertyAccessExpression(n))
    return readRunsAWrite(n, sourceFile) ? [{ object: n.expression, direct: true }] : [];
  if (!isCallExpression(n) && !isNewExpression(n)) return [];
  const out: Written[] = [];
  if (isCallExpression(n) && isPropertyAccessExpression(n.expression)) {
    const { expression: object, name } = n.expression;
    if (callbackWritesArray(n, sourceFile)) out.push({ object, direct: false });
    else if (ARRAY_MUTATORS.has(name.text) || methodWritesThis(name.text, sourceFile, object))
      out.push({ object, direct: true });
  }
  for (const [i, object] of (n.arguments ?? []).entries()) {
    if (!writesArgument(n, i, sourceFile)) continue;
    const taking = calleesOf(n).map((callee) => callee.parameters[i]);
    out.push({ object, direct: taking.some((q) => q !== undefined && takesDirectly(q)) });
  }
  return out;
}

export function writesArgument(call: Call, index: number, sourceFile: SourceFile): boolean {
  return calleesOf(call).some((callee) => {
    const q = callee.parameters[index];
    return q !== undefined && takesThePlace(q, sourceFile);
  });
}

type WithBody = SignatureDeclaration & { readonly body?: Node | undefined };

export function isOfTheFile(fn: WithBody): boolean {
  return (
    isFunctionDeclaration(fn) &&
    fn.body !== undefined &&
    fn.typeParameters === undefined &&
    (isSourceFile(fn.parent) || isModuleBlock(fn.parent))
  );
}

const isUntypedArgument = (p: ParameterDeclaration): boolean =>
  p.type === undefined && (isArrowFunction(p.parent) || isFunctionExpression(p.parent));

const takesWhatItHandsOn = (fn: WithBody): boolean =>
  fn.body !== undefined &&
  (isFunctionDeclaration(fn) ||
    isMethodDeclaration(fn) ||
    isConstructorDeclaration(fn) ||
    isArrowFunction(fn) ||
    isFunctionExpression(fn));

const isQualified = (q: ParameterDeclaration): boolean =>
  (canHaveDecorators(q) ? (q.modifiers?.filter(isDecorator) ?? []) : []).some(
    (d) =>
      isIdentifier(d.expression) && (d.expression.text === 'inout' || d.expression.text === 'out'),
  );

export const takesThePlace = (q: ParameterDeclaration, sourceFile: SourceFile): boolean =>
  isQualified(q) || isWrittenObjectParameter(q, sourceFile);

export const takesDirectly = (q: ParameterDeclaration): boolean =>
  isCodeSignature(q.parent) && isOfTheFile(q.parent) && (isQualified(q) || DIRECT.get(q) === true);

const WRITTEN = nodeRunTable<ParameterDeclaration, boolean>();
const DIRECT = nodeRunTable<ParameterDeclaration, boolean>();

const READING = new Set<ParameterDeclaration>();

export function isWrittenObjectParameter(p: ParameterDeclaration, sourceFile: SourceFile): boolean {
  const known = WRITTEN.get(p);
  if (known !== undefined) return known;
  const fn = p.parent;
  if (
    !isCodeSignature(fn) ||
    !(isOfTheFile(fn) || takesWhatItHandsOn(fn)) ||
    !isIdentifier(p.name) ||
    !(isUntypedArgument(p) || writesAnObject(p.type, sourceFile)) ||
    READING.has(p)
  )
    return false;
  READING.add(p);
  const w = objectWrites(p.name.text, p, (fn as WithBody).body!, sourceFile);
  READING.delete(p);
  const written = w.members.length > 0 && w.wholeAt.length === 0 && (isOfTheFile(fn) || !w.direct);
  WRITTEN.set(p, written);
  DIRECT.set(p, w.direct);
  return written;
}

export function referenceOf(
  p: ParameterDeclaration,
  sourceFile: SourceFile = p.getSourceFile(),
): 'inout' | undefined {
  return isWrittenObjectParameter(p, sourceFile) ? 'inout' : undefined;
}
