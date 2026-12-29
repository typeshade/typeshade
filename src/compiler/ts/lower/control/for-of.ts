import { NodeFlags } from 'typescript/ast';
import { walking } from '../../sequence/moved.js';
import type {
  Expression,
  ForOfStatement,
  Identifier,
  Node,
  SourceFile,
  VariableDeclaration,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { optionalInner } from '../../optional.js';
import type { Expr, Stmt } from '../../../../core/ir/nodes.js';
import { boolT, u32T, type ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import { indexesOf, isPlace } from '../../place-chain.js';
import { irNameOf } from '../../context.js';
import type { CountedLoop } from '../../loop-bound/counted-for.js';
import { withSpan } from '../../span.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';
import { lowerBody } from './body.js';
import { objectWrites } from '../../object-reference/written.js';
import { arrayLengthOf } from '../expression-prop.js';
import { lengthIsKnown } from '../../array-size.js';
import { fixedLengthOf } from '../fixed-length.js';
import { holdIndexesOnce } from '../second-name.js';
import { defineLoopElement } from '../for-of-element.js';
import { isCodeSignature } from '../../syntax/code-signature.js';
import { isNewObject } from '../../new-object.js';
import { bare, rootOf } from '../../object-reference/places.js';
import { writeRules } from '../../binding-model.js';
import { Reader } from '../../source-types.js';

export function lowerForOf(
  node: ForOfStatement,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  if (node.awaitModifier) {
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      'for await iterates an async JS iterable. Shader functions are synchronous.',
      TS_CODES.HOST_STMT,
    );
    return undefined;
  }
  const list = node.initializer;
  const decl = isVariableDeclarationList(list) ? list.declarations[0] : undefined;
  if (
    !isVariableDeclarationList(list) ||
    list.declarations.length !== 1 ||
    !decl ||
    !isIdentifier(decl.name) ||
    (list.flags & (NodeFlags.Const | NodeFlags.Let)) === 0
  ) {
    pushDiag(
      diagnostics,
      sourceFile,
      list,
      'for-of declares one element: `for (const x of xs)` or `for (let x of xs)`.',
      TS_CODES.LOOP_INDUCTION,
    );
    return undefined;
  }
  const array = scope.lower.expression(node.expression, sourceFile, scope, diagnostics);
  if (!array) return undefined;
  if (array.type.kind !== 'array') {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      `for-of iterates an array; this is a ${authorTypeText(array.type)}. Index it with a counted ` +
        `for, or write the value into an array<T, N>.`,
      TS_CODES.TYPE_MISMATCH,
    );
    return undefined;
  }
  const isNewList = isChosen(array) && copiesItsArray(node.expression, array, sourceFile, scope);
  const isCopyOfNamed =
    scope.isInOwnTemp(array) && !isNewObject(node.expression, sourceFile, array.type);
  if (isCopyOfNamed || (!isNamedPlace(array) && !(isNewList && scope.canHoist()))) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      'for-of reads its array on every trip, so the array has to be a name: bind it first, ' +
        '`const xs = …; for (const x of xs)`.',
      TS_CODES.LOOP_BOUND,
    );
    return undefined;
  }
  const fixed = holdIndexesOnce(array, scope);
  if (fixed === undefined) {
    pushDiag(
      diagnostics,
      sourceFile,
      node.expression,
      'for-of reads its array on every trip, and this array is reached through an index that ' +
        'may change: bind the index first, `const k = …; for (const x of xs[k])`.',
      TS_CODES.LOOP_BOUND,
    );
    return undefined;
  }
  const iterated = copiesItsArray(node.expression, fixed, sourceFile, scope)
    ? scope.hoistTemp('_copy', fixed, node.expression)
    : fixed;
  return lowerForOfOver(
    node,
    list,
    decl as VariableDeclaration & { readonly name: Identifier },
    iterated as Expr & { readonly type: { readonly kind: 'array' } & ShaderType },
    sourceFile,
    scope,
    diagnostics,
  );
}

function isChosen(e: Expr): boolean {
  return e.op === 'member' ? isChosen(e.base) : e.op === 'matchExpr';
}

function copiesItsArray(
  source: Expression,
  array: Expr,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  return (
    array.type.kind === 'array' &&
    array.type.size !== undefined &&
    !copiesReadOnlyResource(source, scope) &&
    isNewObject(source, sourceFile, array.type)
  );
}

function copiesReadOnlyResource(source: Expression, scope: LoweringScope): boolean {
  let at = bare(source);
  while (isCallExpression(at) && isPropertyAccessExpression(at.expression))
    at = bare(at.expression.expression);
  const root = rootOf(at);
  const found = root === undefined ? undefined : scope.resolve(root.name.text);
  const rules = found === undefined ? undefined : writeRules(found);
  return rules !== undefined && rules.kind === 'binding' && !rules.mutable;
}

function lowerForOfOver(
  node: ForOfStatement,
  list: VariableDeclarationList,
  decl: VariableDeclaration & { readonly name: Identifier },
  array: Expr & { readonly type: { readonly kind: 'array' } & ShaderType },
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Stmt | undefined {
  const length =
    fixedLengthOf(array.type, 'u32', scope) ??
    arrayLengthOf(array, node.expression, sourceFile, scope, diagnostics);
  if (!length) return undefined;
  const elemType = array.type.elem;
  const mutable = (list.flags & NodeFlags.Let) !== 0;
  scope.push();
  scope.enterLoop();
  try {
    const i = { op: 'varref' as const, type: u32T, name: scope.defineTemp('_i', u32T, true) };
    let element;
    try {
      element = defineLoopElement(scope, decl.name.text, elemType, mutable, array);
    } catch (e) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl.name,
        e instanceof Error ? e.message : String(e),
        TS_CODES.DUPLICATE_SYMBOL,
      );
      return undefined;
    }
    scope.recordDeclaration(sourceFile, decl.name, {
      name: decl.name.text,
      kind: 'local',
      type: elemType,
      mutable,
    });
    const read: Expr = { op: 'index', type: elemType, base: array, idx: i };
    const through = objectWrites(decl.name.text, decl, node.statement, sourceFile);
    const inner = optionalInner(elemType);
    const held = inner ?? elemType;
    const object = held.kind === 'struct' || held.kind === 'array';
    const names =
      object && inner === undefined && isNamedPlace(array) && through.wholeAt.length === 0;
    const arrayRoot = ((): string | undefined => {
      let at = array as Expr;
      while (at.op === 'member' || at.op === 'index') at = at.base;
      return at.op === 'varref' || at.op === 'param' ? at.name : undefined;
    })();
    if (
      object &&
      inner !== undefined &&
      (through.members.length > 0 ||
        (arrayRoot !== undefined &&
          objectWrites(
            arrayRoot,
            new Reader(sourceFile).declOf(arrayRoot, node),
            node.statement,
            sourceFile,
          ).members.length > 0))
    ) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl.name,
        `"${decl.name.text}" names an element that may be absent, and the loop writes the ` +
          `array or the element. A loop name over objects that may be absent, written in the ` +
          `loop, is not supported yet (change 0142, stage 2). Loop over the indexes.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    if (names && through.captured) {
      pushDiag(
        diagnostics,
        sourceFile,
        decl.name,
        `"${decl.name.text}" names an element of the array, and a function inside the loop ` +
          `uses "${decl.name.text}". A loop name that a local function captures is not ` +
          `supported yet (change 0142, stage 2). Loop over the indexes and read the element ` +
          `in that function.`,
        TS_CODES.UNSUPPORTED,
      );
      return undefined;
    }
    scope.bindDeclaration(decl, element);
    if (names) {
      for (const use of usesOf(decl.name.text, node.statement))
        scope.setChainAlias(use, (): Expr => ({
          op: 'index',
          type: elemType,
          base: array,
          idx: i,
        }));
    }
    const bind: Stmt = mutable
      ? { s: 'var', name: irNameOf(element), type: elemType, init: read }
      : { s: 'let', name: irNameOf(element), expr: read };
    withSpan(bind, sourceFile, list);
    const body = lowerBody(node.statement, sourceFile, scope, diagnostics);
    const one = { op: 'lit' as const, type: u32T, value: 1 };
    const loop: Stmt = {
      s: 'for',
      init: { s: 'var', name: i.name, type: u32T, init: { op: 'lit', type: u32T, value: 0 } },
      cond: { op: 'compare', type: boolT, cop: '<', a: i, b: length },
      update: { s: 'assign', target: i, expr: { op: 'binop', type: u32T, bop: '+', a: i, b: one } },
      body: names ? body : [bind, ...body],
      counted: {
        name: i.name,
        op: 'add',
        step: 1,
        start: 0,
        ...(lengthIsKnown(array.type) ? { bound: array.type.size, trips: array.type.size } : {}),
      },
    };
    return walking(loop, array);
  } finally {
    scope.exitLoop();
    scope.pop();
  }
}

function usesOf(name: string, body: Node): Identifier[] {
  const out: Identifier[] = [];
  const walk = (n: Node): void => {
    if (
      isCodeSignature(n) &&
      n.parameters.some((q) => isIdentifier(q.name) && q.name.text === name)
    )
      return;
    if (isIdentifier(n) && n.text === name) {
      const parent = n.parent;
      const property =
        (isPropertyAccessExpression(parent) && parent.name === n) ||
        (isPropertyAssignment(parent) && parent.name === n) ||
        (isVariableDeclaration(parent) && parent.name === n);
      if (!property) out.push(n);
    }
    n.forEachChild(walk);
  };
  walk(body);
  return out;
}

export function countedFact(loop: CountedLoop): NonNullable<(Stmt & { s: 'for' })['counted']> {
  return {
    name: loop.name,
    op: loop.op,
    step: loop.step,
    ...(loop.start !== undefined ? { start: loop.start } : {}),
    ...(loop.bound !== undefined ? { bound: loop.bound } : {}),
    ...(loop.trips !== undefined ? { trips: loop.trips } : {}),
  };
}

const isNamedPlace = (e: Expr): boolean =>
  isPlace(e) && indexesOf(e).every((i) => i.op === 'lit' || isNamedPlace(i));
