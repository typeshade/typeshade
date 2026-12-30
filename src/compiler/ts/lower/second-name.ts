// Implements: Rule 6.10, Rule 8.8, Rule 8.28 (docs/language-design.md; traced in reqs/).

import { NodeFlags } from 'typescript/ast';
import type {
  Expression,
  Node,
  ParameterDeclaration,
  SourceFile,
  VariableDeclaration,
  VariableDeclarationList,
} from 'typescript/ast';
import {
  isConditionalExpression,
  isElementAccessExpression,
  isFunctionLike,
  isBinaryExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isIdentifier,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isTypeNode,
  isVariableStatement,
} from 'typescript/ast/is';
import { copiedObjectsActive } from '../../../core/copied-objects.js';
import { logicalTypeKey as typeKey, optionalInner } from '../optional.js';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { cloneIr, type LoweringScope } from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { aliasedCall, isNewObject } from '../new-object.js';
import { isObjectType, isValueType } from '../object-type.js';
import { recordedValueType } from './optional-values/value-types.js';
import { deferRefusal } from './pending-shares.js';
import { objectWrittenAround, usesOfDeclared, wholeWrite } from '../object-share/uses.js';
import { rootThroughChain } from '../object-share/chain-names.js';
import { holdApart, noteCopied } from '../object-share/held-apart.js';
import { isReplacedByItsIndex } from '../object-share/replaced-by-index.js';
import { canBeHeldApart } from '../object-share/replaced-while-named.js';
import { bare, fileFunction } from '../object-reference/places.js';
import { isPlace, isPlaceOfConstant } from '../place-chain.js';
import { writtenAfterNamingSentence, type Read } from '../link/plain/sentences.js';
import { placedReadOf } from '../written-context.js';
import { suggestedName } from './function-signature/pattern-parameter.js';

function pushDiag(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: TsCode,
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}

export function holdIndexesOnce(e: Expr, scope: LoweringScope): Expr | undefined {
  if (e.op === 'member') {
    const base = holdIndexesOnce(e.base, scope);
    return base === undefined ? undefined : { ...e, base };
  }
  if (e.op === 'index') {
    const base = holdIndexesOnce(e.base, scope);
    if (base === undefined) return undefined;
    if (e.idx.op === 'lit') return { ...e, base };
    if (!scope.canHoist()) return undefined;
    return { ...e, base, idx: scope.hoistTemp('_at', e.idx, e.idx) };
  }
  return e;
}

function placedRead(
  expression: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Read | undefined {
  const e = bare(expression);
  if (isConditionalExpression(e)) {
    return placedRead(e.whenTrue, sourceFile, scope) ?? placedRead(e.whenFalse, sourceFile, scope);
  }
  if (isPropertyAccessExpression(e) || isElementAccessExpression(e))
    return placedRead(e.expression, sourceFile, scope);
  if (!isIdentifier(e) || scope.resolve(e.text)?.kind !== 'module') return undefined;
  return placedReadOf(sourceFile, e.text);
}

export function copyOfObject(
  decl: VariableDeclaration | ParameterDeclaration,
  name: Node,
  isConst: boolean,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  type: ShaderType,
  scope: LoweringScope,
): boolean {
  if (isConst && !objectWrittenAround(decl, sourceFile)) return true;
  const written = name.getText(sourceFile);
  const value = decl.initializer;
  const read = value && placedRead(value, sourceFile, scope);
  const call = (decl.initializer ?? decl).getText(sourceFile).replace(/\s+/g, ' ');
  deferRefusal(diagnostics, {
    sourceFile,
    node: name,
    type,
    name: written,
    code: TS_CODES.UNSUPPORTED,
    message: isParameterDeclaration(decl)
      ? `"${written}" would name a part of the object that the destructured parameter takes, ` +
        `which already has a name, and the function writes an object after that. One object ` +
        `under two names is not supported yet (change 0142, stage 2). Name the parameter, ` +
        `"${suggestedName(decl, decl.getSourceFile())}", and read and write the part through that name.`
      : read !== undefined
        ? writtenAfterNamingSentence(written, read)
        : `"${written}" would name an object that "${call}" gives back, which may ` +
          `already have a name, and the function writes an object after that. One object under ` +
          `two names is not supported yet (change 0142, stage 2). Read what you need from the ` +
          `call first, or write through the name that holds the object.`,
  });
  return true;
}

export function secondNameOf(
  decl: VariableDeclaration,
  init: Expr,
  annotated: ShaderType | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): 'bound' | 'refused' | 'none' {
  const type = annotated ?? init.type;
  noteCopied(decl, false);
  if (!isObjectType(type) && !isObjectType(init.type)) return 'none';
  if (copiedObjectsActive() || !isIdentifier(decl.name) || decl.initializer === undefined)
    return 'none';
  if (isNewObject(decl.initializer, sourceFile, init.type)) return 'none';
  const name = decl.name.text;
  const list = decl.parent as VariableDeclarationList;
  const isConst = (list.flags & NodeFlags.Const) !== 0;
  const direct = bare(decl.initializer);
  const given = aliasedCall(decl)?.argument;
  const isReceiver = given !== undefined && isCallExpression(direct) && !fileFunction(direct);
  if (isReceiver && isConst && !objectWrittenAround(decl, sourceFile)) {
    holdApart(decl);
    return 'none';
  }
  const named = given ?? direct;
  const held = recordedValueType(named);
  if (held !== undefined && isValueType(held)) return 'none';
  const from = isIdentifier(named) ? named : undefined;
  const place = !isReceiver
    ? init
    : (scope.lower.expression(given, sourceFile, scope, diagnostics) ?? init);
  const target = from === undefined ? undefined : scope.resolve(from.text);
  const refuse = (node: Node, message: string): 'refused' => {
    pushDiag(diagnostics, sourceFile, node, message, TS_CODES.UNSUPPORTED);
    return 'refused';
  };
  const sameType = typeKey(init.type) === typeKey(type) && optionalInner(init.type) === undefined;
  const plain =
    target !== undefined &&
    from !== undefined &&
    scope.chainAlias(from) === undefined &&
    (target.kind === 'local' || target.kind === 'param' || target.kind === 'binding') &&
    typeKey(target.type) === typeKey(type);
  const isNamedPlace =
    !isBinaryExpression(direct) &&
    isPlace(place) &&
    !isPlaceOfConstant(place) &&
    !scope.isInOwnTemp(place) &&
    (place === init || typeKey(place.type) === typeKey(type));
  if (!sameType || !(plain || isNamedPlace)) {
    if (
      optionalInner(type) === undefined &&
      optionalInner(init.type) === undefined &&
      type.kind === 'struct' &&
      init.type.kind === 'struct' &&
      typeKey(type) !== typeKey(init.type)
    )
      return 'none';
    if (given !== undefined && canHoldACopy(decl, direct, type, sourceFile, scope)) {
      holdApart(decl);
      return 'none';
    }
    copyOfObject(decl, decl.name, isConst, sourceFile, diagnostics, init.type, scope);
    noteCopied(decl, true);
    return 'none';
  }
  let region: Node = list.parent;
  if (isVariableStatement(region)) region = region.parent;
  const uses = usesOfDeclared(decl, region, sourceFile);
  if (uses.some((u) => functionBetween(u, region))) {
    return refuse(decl.name, capturedSecondName(name));
  }
  if (uses.some((u) => wholeWrite(u) === 'compound')) return 'none';
  const assigned = uses.some((u) => wholeWrite(u) === 'assign');
  if (assigned) {
    deferRefusal(diagnostics, {
      sourceFile,
      node: decl.name,
      type,
      code: TS_CODES.UNSUPPORTED,
      message:
        `"${name}" is a second name of an object that already has a name, and "${name}" is ` +
        `assigned again later. Following which object each name then refers to is not ` +
        `supported yet (change 0142, stage 2). Give "${name}" its own variable for the second ` +
        `object.`,
    });
    noteCopied(decl, true);
    return 'none';
  }
  if (canHoldACopy(decl, direct, type, sourceFile, scope)) {
    holdApart(decl);
    return 'none';
  }
  if (!plain && isReplacedByItsIndex(direct, sourceFile)) {
    if (uses.length > 0)
      return refuse(decl.name, leftByItsIndex(name, decl.initializer.getText(sourceFile)));
    holdApart(decl);
    return 'none';
  }
  const mutable = !isConst;
  try {
    if (plain) {
      scope.defineAlias(name, target!);
      scope.bindDeclaration(decl, target!);
    } else scope.define({ kind: 'local', name, type, mutable });
  } catch (e) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.name,
      e instanceof Error ? e.message : String(e),
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return 'refused';
  }
  scope.recordDeclaration(sourceFile, decl.name, {
    name,
    kind: 'local',
    type,
    mutable: plain ? target!.mutable : mutable,
  });
  if (plain) return 'bound';
  const fixed = holdIndexesOnce(place, scope);
  if (fixed === undefined) {
    return refuse(
      decl.name,
      `"${name}" names "${decl.initializer.getText(sourceFile)}", and an index in it is read ` +
        `once, where "${name}" is declared. This statement cannot hold the index. Declare the ` +
        `index first, const k = …, and name ps[k].`,
    );
  }
  for (const use of uses) scope.setChainAlias(use, (): Expr => cloneIr(fixed));
  return 'bound';
}

function canHoldACopy(
  decl: VariableDeclaration,
  written: Expression,
  type: ShaderType,
  sourceFile: SourceFile,
  scope: LoweringScope,
): boolean {
  if (type.kind === 'array' && type.size === undefined) return false;
  const from = aliasedCall(decl)?.argument ?? written;
  const root = rootThroughChain(from, sourceFile);
  const space = root === undefined ? undefined : scope.resolve(root)?.space;
  if (space !== undefined && space !== 'private') return false;
  return canBeHeldApart(decl, from, sourceFile);
}

const leftByItsIndex = (name: string, place: string): string =>
  `"${name}" would name "${place}", and an index in it may put another object there. ` +
  `TypeScript names the object from before the index, which is not supported yet where the ` +
  `function writes an object after that or where the list is in storage (change 0142, stage 2). ` +
  `To name the new object, take the index in a const on a line of its own first.`;

function capturedSecondName(name: string): string {
  return (
    `"${name}" is a second name of an object that already has a name, and a function inside ` +
    `this one uses it, which is not supported yet (change 0142, stage 2). Use the first name ` +
    `in that function.`
  );
}

export function refuseCapturedRuntimeArray(
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!isIdentifier(decl.name)) return false;
  let region: Node = decl.parent.parent;
  if (isVariableStatement(region)) region = region.parent;
  const uses = usesOfDeclared(decl, region, sourceFile);
  if (!uses.some((u) => localFunctionUses(u, region))) return false;
  const name = decl.name.text;
  const named = decl.initializer !== undefined && isIdentifier(bare(decl.initializer));
  const message = named
    ? capturedSecondName(name)
    : `"${name}" is an array that this function makes, and a function inside this one ` +
      `uses it, which is not supported yet. Use "${name}" outside that function.`;
  pushDiag(diagnostics, sourceFile, decl.name, message, TS_CODES.UNSUPPORTED);
  return true;
}

function localFunctionUses(n: Node, region: Node): boolean {
  let inFunction = false;
  for (let at = n.parent; at !== undefined && at !== region; at = at.parent) {
    if (isTypeNode(at) || isClassLikeDeclaration(at)) return false;
    if (isFunctionLike(at)) inFunction = true;
  }
  return inFunction;
}

function functionBetween(n: Node, region: Node): boolean {
  for (let at = n.parent; at !== undefined && at !== region; at = at.parent)
    if (isFunctionLike(at)) return true;
  return false;
}
