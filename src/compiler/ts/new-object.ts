// Why: Rule 8.8 (docs/language-design.md); the reqs/ item of Rule 8.8 reads this keyword in this file.

import { ModifierFlags, SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Declaration,
  Expression,
  FunctionDeclaration,
  FunctionLikeDeclaration,
  Identifier,
  Node,
  PropertyAccessExpression,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBlock,
  isCallExpression,
  isClassDeclaration,
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isNewExpression,
  isObjectLiteralExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import type { ShaderType } from '../../core/ir/types.js';
import { functionHeldBy, returnsThis as givesBackThis } from './class-names/method-shape.js';
import { fileFunctionNamed } from './file-function.js';
import { functionsOfHeldCall } from './function-values/held-call-members.js';
import { localFunctionNamed, resultTypeOfParameter } from './local-function.js';
import { isObjectType } from './object-type.js';
import { declarationOf } from './lower/closures.js';
import { isArrayConstructorExpression } from './lower/array-constructor/form.js';
import { callsArrayMethod } from './array-receiver.js';
import { Reader, eachOwn, isPropertyName } from './source-types.js';
import { isPlainPlace, membersNamed } from './source-types/members.js';
import { elementType } from './source-types/element-type.js';
import {
  bare,
  fileFunction,
  rootOf,
  writeTargets,
  writesAnObject,
} from './object-reference/places.js';
import { hasEffect, isLiteralNode } from './lower/hoist-order.js';
import { readRunsAWrite } from './object-reference.js';
import { mayReach } from './object-reference/members.js';
import { nodeRunTable } from './source-file/run-state.js';

export function isNewObject(e: Expression, sourceFile: SourceFile, lowered?: ShaderType): boolean {
  return newObject(
    e,
    new Reader(sourceFile, (x) => (x === e || x === bare(e) ? lowered : undefined)),
  );
}

export function callGivesNewObject(
  e: Expression,
  sourceFile: SourceFile,
  lowered: ShaderType,
): boolean {
  if (isNewObject(e, sourceFile, lowered)) return true;
  const x = bare(e);
  if (isPropertyAccessExpression(x)) {
    const getters = membersNamed(x.name.text, sourceFile);
    return (
      getters.length > 0 &&
      getters.every((m) => isGetAccessorDeclaration(m) && makesNewObject(m, sourceFile))
    );
  }
  if (!isCallExpression(x)) return false;
  const local = new Reader(sourceFile).localFunction(x);
  if (local !== undefined) return makesNewObject(local, sourceFile);
  if (!isPropertyAccessExpression(x.expression)) return false;
  const members = membersNamed(x.expression.name.text, sourceFile);
  return (
    members.length > 0 &&
    members.every((m) => isMethodDeclaration(m) && makesNewObject(m, sourceFile))
  );
}

function makesNewObject(fn: FunctionLikeDeclaration, sourceFile: SourceFile): boolean {
  const { body } = fn;
  if (body === undefined || isBlock(body)) return returnsNew(fn, sourceFile);
  return onceForEach(fn, () => isAbsent(bare(body)) || newObject(body, new Reader(sourceFile)));
}

const heldCallMakesNewObject = (call: CallExpression, sourceFile: SourceFile): boolean =>
  functionsOfHeldCall(call, sourceFile)?.every((fn) => makesNewObject(fn, sourceFile)) === true;

function isFieldOfHeldCall(x: PropertyAccessExpression, sourceFile: SourceFile): boolean {
  const owner = bare(x.expression);
  const isField = !membersNamed(x.name.text, sourceFile).some(
    (m) => isGetAccessorDeclaration(m) || isMethodDeclaration(m),
  );
  if (!isField) return false;
  if (isPropertyAccessExpression(owner)) return isFieldOfHeldCall(owner, sourceFile);
  return isCallExpression(owner) && heldCallMakesNewObject(owner, sourceFile);
}

export const isAbsent = (e: Expression): boolean =>
  e.kind === SyntaxKind.NullKeyword || (isIdentifier(e) && e.text === 'undefined');

export function newObject(e: Expression, reader: Reader): boolean {
  const x = bare(e);
  const sf = reader.sourceFile;
  if (isNewExpression(x) || isObjectLiteralExpression(x) || isArrayLiteralExpression(x))
    return true;
  if (isArrayConstructorExpression(x)) return true;
  if (isConditionalExpression(x)) {
    const arm = (a: Expression): boolean => {
      const v = bare(a);
      return isAbsent(v) || newObject(v, reader);
    };
    return arm(x.whenTrue) && arm(x.whenFalse);
  }
  if (isPropertyAccessExpression(x))
    return staticFactory(x, 'get', reader) || isFieldOfHeldCall(x, sf);
  if (!isCallExpression(x)) return false;
  if (heldCallMakesNewObject(x, sf)) return true;
  const callee = x.expression;
  if (isIdentifier(callee)) {
    const f = fileFunction(x);
    if (f !== undefined) return returnsNew(f, sf);
    return (
      callee.text !== 'select' &&
      reader.localFunction(x) === undefined &&
      !reader.declaresName(callee.text, callee)
    );
  }
  if (!isPropertyAccessExpression(callee)) return false;
  const ofNamespace = fileFunction(x);
  if (ofNamespace !== undefined) return returnsNew(ofNamespace, sf);
  if (
    callee.name.text === 'slice' &&
    x.arguments.length === 0 &&
    callsArrayMethod(callee, reader)
  ) {
    const t = reader.lowered?.(x);
    if (t?.kind === 'array') return !isObjectType(t.elem);
    const elem = elementType(reader.typeOf(callee.expression));
    return elem !== undefined && !writesAnObject(elem, sf);
  }
  if (callee.name.text === 'map' && callsArrayMethod(callee, reader)) {
    const t = reader.lowered?.(x);
    if (t?.kind === 'array') return !isObjectType(t.elem);
    const f = x.arguments[0] === undefined ? undefined : bare(x.arguments[0]);
    if (f !== undefined && (isArrowFunction(f) || isFunctionExpression(f))) {
      if (f.type !== undefined) return !writesAnObject(f.type, sf);
      return !isBlock(f.body) && !reader.isObject(f.body);
    }
    const result = f === undefined ? undefined : resultTypeOf(f);
    if (result !== undefined) return !writesAnObject(result, sf);
  }
  if (staticFactory(callee, 'method', reader)) return true;
  const { running, fields } = mayReach(callee.expression, callee.name.text, 'method', reader);
  const held = fields.map(functionHeldBy).filter((fn) => fn !== undefined);
  if (running.length === 0 && held.length > 0 && held.length === fields.length)
    if (held.every((fn) => makesNewObject(fn, sf))) return true;
  const members = membersNamed(callee.name.text, sf);
  return (
    members.length > 0 &&
    members.every(
      (m) =>
        (isMethodDeclaration(m) && m.body !== undefined && returnsThis(m.body)) ||
        (isPropertyDeclaration(m) && givesBackThis(functionHeldBy(m)?.body)),
    ) &&
    newObject(callee.expression, reader)
  );
}

function resultTypeOf(f: Expression): TypeNode | undefined {
  const named = fileFunctionNamed(f);
  if (named !== undefined || !isIdentifier(f)) return named?.type;
  const local = localFunctionNamed(f);
  return local === undefined ? resultTypeOfParameter(f) : local.type;
}

function staticFactory(
  x: PropertyAccessExpression,
  kind: 'get' | 'method',
  reader: Reader,
): boolean {
  const sf = reader.sourceFile;
  const owner = bare(x.expression);
  if (!isIdentifier(owner)) return false;
  const members = membersNamed(x.name.text, sf);
  const cls = declarationOf(owner);
  return (
    cls !== undefined &&
    isClassDeclaration(cls) &&
    members.length > 0 &&
    members.every(
      (m) =>
        (kind === 'get' ? isGetAccessorDeclaration(m) : isMethodDeclaration(m)) &&
        getCombinedModifierFlags(m as Declaration) & ModifierFlags.Static &&
        returnsNew(m as FunctionLikeDeclaration, sf),
    )
  );
}

function returnsThis(body: Node): boolean {
  let returns = 0;
  let every = true;
  eachOwn(body, (n) => {
    if (!isReturnStatement(n)) return;
    returns++;
    every &&= n.expression !== undefined && bare(n.expression).kind === SyntaxKind.ThisKeyword;
  });
  return every && returns > 0;
}

const NEW = nodeRunTable<FunctionLikeDeclaration, boolean>();

function returnsNew(fn: FunctionLikeDeclaration, sourceFile: SourceFile): boolean {
  return onceForEach(fn, () => everyReturn(fn, new Reader(sourceFile), () => false));
}

function onceForEach(fn: FunctionLikeDeclaration, isNew: () => boolean): boolean {
  const known = NEW.get(fn);
  if (known !== undefined) return known;
  NEW.set(fn, false);
  const every = isNew();
  NEW.set(fn, every);
  return every;
}

function everyReturn(
  fn: FunctionLikeDeclaration,
  reader: Reader,
  allowed: (v: Identifier) => boolean,
): boolean {
  if (fn.body === undefined) return false;
  let returns = 0;
  let every = true;
  eachOwn(fn.body, (n) => {
    if (!isReturnStatement(n) || n.expression === undefined) return;
    returns++;
    const v = bare(n.expression);
    every &&=
      isAbsent(v) ||
      newObject(v, reader) ||
      (isIdentifier(v) && (allowed(v) || builtLocal(v, fn, reader)));
  });
  return every && returns > 0;
}

export function returnsNewOrParameter(fn: FunctionLikeDeclaration, at: number): boolean {
  const reader = new Reader(fn.getSourceFile());
  const p = fn.parameters[at];
  let assigned = false;
  eachOwn(fn.body ?? fn, (n) => {
    for (const t of writeTargets(n)) {
      const x = bare(t);
      if (isIdentifier(x) && reader.declOf(x.text, x) === p) assigned = true;
    }
  });
  return !assigned && everyReturn(fn, reader, (v) => reader.declOf(v.text, v) === p);
}

function builtLocal(id: Identifier, fn: FunctionLikeDeclaration, reader: Reader): boolean {
  const d = reader.declOf(id.text, id);
  if (
    d === undefined ||
    !isVariableDeclaration(d) ||
    !declaredIn(d, fn.body!) ||
    d.initializer === undefined ||
    !newObject(d.initializer, reader)
  )
    return false;
  let kept = true;
  const walk = (n: Node): void => {
    if (isIdentifier(n) && n.text === id.text && n.parent !== d && !isPropertyName(n)) {
      let p = n.parent;
      while (isParenthesizedExpression(p)) p = p.parent;
      const through =
        ((isPropertyAccessExpression(p) || isElementAccessExpression(p)) &&
          bare(p.expression) === n) ||
        isReturnStatement(p);
      if (!through && reader.declOf(n.text, n) === d) kept = false;
    }
    n.forEachChild(walk);
  };
  walk(fn.body!);
  return kept;
}

function declaredIn(d: Node, body: Node): boolean {
  for (let at = d.parent; at !== undefined; at = at.parent) if (at === body) return true;
  return false;
}

export function returnsItsParameter(callee: FunctionDeclaration): number | undefined {
  if (callee.body === undefined) return undefined;
  const params = callee.parameters.map((p) => (isIdentifier(p.name) ? p.name.text : ''));
  let at: number | undefined;
  let ok = true;
  eachOwn(callee.body, (n) => {
    if (!isReturnStatement(n)) return;
    const v = n.expression === undefined ? undefined : bare(n.expression);
    const i = v !== undefined && isIdentifier(v) ? params.indexOf(v.text) : -1;
    if (i < 0 || (at !== undefined && at !== i)) ok = false;
    else at = i;
  });
  if (!ok || at === undefined) return undefined;
  const name = params[at]!;
  eachOwn(callee.body, (n) => {
    for (const t of writeTargets(n)) {
      const root = rootOf(t);
      if (root !== undefined && root.whole && root.name.text === name) ok = false;
    }
    if (isVariableDeclaration(n) && isIdentifier(n.name) && n.name.text === name) ok = false;
  });
  return ok ? at : undefined;
}

function mayHaveEffect(n: Node): boolean {
  const getterWrites = (x: Node): boolean =>
    (isPropertyAccessExpression(x) && readRunsAWrite(x, x.getSourceFile())) ||
    x.forEachChild((c) => getterWrites(c) || undefined) === true;
  return hasEffect(n) || getterWrites(n);
}

function onlyGivesBack(call: CallExpression): Expression | undefined {
  const callee = fileFunction(call);
  const at = callee === undefined ? undefined : returnsItsParameter(callee);
  if (at === undefined || mayHaveEffect(callee!.body!)) return undefined;
  const mayRunItsDefault = (fallback: Expression | undefined, i: number): boolean => {
    const given = call.arguments[i];
    const isGiven = given !== undefined && isLiteralNode(bare(given));
    return fallback !== undefined && !isGiven && mayHaveEffect(fallback);
  };
  if (callee!.parameters.some((p, i) => mayRunItsDefault(p.initializer, i))) return undefined;
  return call.arguments.some((a, i) => i !== at && mayHaveEffect(a))
    ? undefined
    : call.arguments[at];
}

export function givenObject(e: Expression): Expression {
  const x = bare(e);
  const given = isCallExpression(x) ? onlyGivesBack(x) : undefined;
  return given === undefined ? x : givenObject(given);
}

function isFieldChain(e: Expression): boolean {
  const at = bare(e);
  if (isIdentifier(at) || at.kind === SyntaxKind.ThisKeyword) return true;
  return (
    isPropertyAccessExpression(at) &&
    isPlainPlace(at, at.getSourceFile()) &&
    isFieldChain(at.expression)
  );
}

function receiverGivenBackBy(call: CallExpression): Expression | undefined {
  if (!isPropertyAccessExpression(call.expression)) return undefined;
  const { expression, name } = call.expression;
  const receiver = bare(expression);
  const object = isCallExpression(receiver) ? receiverGivenBackBy(receiver) : receiver;
  if (object === undefined || !isFieldChain(object)) return undefined;
  const { running, fields } = mayReach(
    receiver,
    name.text,
    'method',
    new Reader(call.getSourceFile()),
  );
  const bodies = [...running.map((m) => m.body), ...fields.map((f) => functionHeldBy(f)?.body)];
  return bodies.length > 0 && bodies.every(givesBackThis) ? object : undefined;
}

export function aliasedCall(
  decl: VariableDeclaration,
): { readonly argument: Expression; readonly call: CallExpression } | undefined {
  if (decl.initializer === undefined) return undefined;
  const call = bare(decl.initializer);
  if (!isCallExpression(call)) return undefined;
  const callee = fileFunction(call);
  const exact = callee === undefined ? undefined : returnsItsParameter(callee);
  if (exact === undefined) {
    const object = receiverGivenBackBy(call);
    return object === undefined ? undefined : { argument: bare(object), call };
  }
  const a = call.arguments[exact];
  if (a === undefined) return undefined;
  const argument = bare(a);
  return isIdentifier(argument) ? { argument, call } : undefined;
}
