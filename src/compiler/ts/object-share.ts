// Implements: Rule 8.8, Rule 8.25 (docs/language-design.md; traced in reqs/).

import { SyntaxKind } from 'typescript/ast';
import type { Expression, Identifier, Node, SourceFile, TypeNode } from 'typescript/ast';
import {
  isFunctionLike,
  isArrayLiteralExpression,
  isBinaryExpression,
  isCallExpression,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isForOfStatement,
  isIdentifier,
  isNewExpression,
  isObjectLiteralExpression,
  isOmittedExpression,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isSpreadAssignment,
  isSpreadElement,
  isUnionTypeNode,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { namesOfOneObject } from './object-reference.js';
import { calleesOf } from './object-reference/callees.js';
import { writesArgument } from './object-reference/written.js';
import type { ShaderType } from '../../core/ir/types.js';
import { aliasedCall, newObject } from './new-object.js';
import { isObjectType } from './object-type.js';
import { Reader, eachOwn, isStatement, loopsAround, within } from './source-types.js';
import { type Fn, ASSIGNS, ownerOf } from './object-share/uses.js';
import { isHeldApart } from './object-share/held-apart.js';
import { replacedWhileNamed } from './object-share/replaced-while-named.js';
import { ARRAY_MUTATORS, bare, rootOf, choicesOf } from './object-reference/places.js';
import { callsArrayMethod } from './array-receiver.js';
import { isUnion } from './union/registry.js';
import { isShorthandProperty } from './syntax/shorthand-property.js';
import { namesFieldThroughChain } from './object-share/chain-names.js';
import { isPlainPlace } from './source-types/members.js';

export interface SharedObject {
  readonly node: Node;
  readonly text: string;
  readonly pairing?: true;
  readonly store?: { readonly type: ShaderType | undefined; readonly ofDefault: boolean };
}

function writtenNames(properties: readonly Node[]): ReadonlySet<string> {
  const names = new Set<string>();
  for (const prop of properties) {
    if (!isPropertyAssignment(prop) && !isShorthandProperty(prop)) continue;
    if (isIdentifier(prop.name)) names.add(prop.name.text);
  }
  return names;
}

export function sharedObjects(
  fn: Fn,
  sourceFile: SourceFile,
  typeOf: (e: Expression) => ShaderType | undefined = () => undefined,
  readSource = true,
  objectsIn: (spread: ShaderType) => readonly string[] | undefined = () => undefined,
): SharedObject[] {
  const out: SharedObject[] = [];
  const body = fn.body;
  if (body === undefined) return out;
  const reader = new Reader(sourceFile, typeOf);
  const generic =
    fn.typeParameters !== undefined ||
    (isClassLikeDeclaration(fn.parent) && fn.parent.typeParameters !== undefined);
  const objectLike = (e: Expression): boolean => {
    const t = typeOf(bare(e));
    if (t !== undefined) return isObjectType(t);
    return readSource && ownerOf(e) === fn && !generic ? reader.isObject(e) : false;
  };
  const isCtor = isConstructorDeclaration(fn);
  const text = (e: Node): string => e.getText(sourceFile).replace(/\s+/g, ' ');

  const localOf = (id: Identifier, intoThis: boolean): Node | undefined => {
    const d = reader.declOf(id.text, id);
    if (d === undefined) return undefined;
    if (isCtor && intoThis && isParameterDeclaration(d) && d.parent === fn) return d;
    if (!isVariableDeclaration(d) || !isIdentifier(d.name) || ownerOf(d) !== ownerOf(id))
      return undefined;
    const list = d.parent;
    if (isVariableDeclarationList(list) && isForOfStatement(list.parent)) return undefined;
    return d.initializer === undefined || newObject(d.initializer, reader) ? d : undefined;
  };

  const usedAfter = (id: Identifier, d: Node, stored: Node): boolean => {
    const named = namesOfOneObject(id, body, sourceFile);
    const loops = loopsAround(stored, body).filter((l) => !within(d, l));
    if (loops.length > 0) return true;
    let statement: Node = stored;
    while (statement.parent !== undefined && !isStatement(statement)) statement = statement.parent;
    let hit = false;
    const walk = (n: Node): void => {
      if (isIdentifier(n) && n !== id && named(n)) {
        if (n.getStart(sourceFile) >= stored.end || within(n, statement)) hit = true;
        for (let at = n.parent; at !== undefined && at !== body; at = at.parent)
          if (isFunctionLike(at)) hit = true;
      }
      if (!hit) n.forEachChild(walk);
    };
    walk(body);
    return hit;
  };

  let ofDefault = false;
  const store = (value: Expression, intoThis = false): void => {
    const v = bare(value);
    if (v.kind === SyntaxKind.NullKeyword || (isIdentifier(v) && v.text === 'undefined')) return;
    if (!objectLike(v) || newObject(v, reader)) return;
    const d = isIdentifier(v) ? localOf(v, intoThis) : undefined;
    if (d !== undefined && !usedAfter(v as Identifier, d, value)) return;
    out.push({
      node: value,
      store: { type: typeOf(v), ofDefault },
      text:
        d !== undefined
          ? `"${text(value)}" is stored in a second place here, and it is used after that. One ` +
            `object under two names is not supported yet (change 0142, stage 3). Store it where ` +
            `it is last used, or build a new object for the second place.`
          : `"${text(value)}" already has a name, and this ${ofDefault ? 'default' : 'statement'} gives it a ` +
            `second place. One object under two names is not supported yet (change 0142, stage 3). ` +
            `Build a new object for the second place.`,
    });
  };
  const rootIsThis = (e: Expression): boolean => {
    let at = bare(e);
    while (isPropertyAccessExpression(at) || isElementAccessExpression(at))
      at = bare(at.expression);
    return at.kind === SyntaxKind.ThisKeyword;
  };

  const skip = new Set<Node>();
  const storesIn = (n: Node): void => {
    if (isBinaryExpression(n) && ASSIGNS.has(n.operatorToken.kind)) {
      const left = bare(n.left);
      if (!isArrayLiteralExpression(left)) return store(n.right, rootIsThis(left));
      const right = bare(n.right);
      const values = isArrayLiteralExpression(right) ? right.elements : undefined;
      const key = (es: readonly Expression[]): string => es.map(text).sort().join('\n');
      skip.add(left);
      if (values !== undefined) skip.add(right);
      if (
        values !== undefined &&
        values.length === left.elements.length &&
        new Set(values.map(text)).size === values.length &&
        key(values) === key(left.elements)
      )
        return;
      left.elements.forEach((p, i) => {
        if (isOmittedExpression(p) || isSpreadElement(p)) return;
        const value = values?.[i];
        if (value !== undefined) store(value, rootIsThis(p));
        else if (objectLike(p)) store(n.right, rootIsThis(p));
      });
    } else if (isArrayLiteralExpression(n) && !skip.has(n)) {
      for (const el of n.elements) if (!isSpreadElement(el)) store(el);
    } else if (isObjectLiteralExpression(n)) {
      for (const [i, prop] of n.properties.entries()) {
        if (isPropertyAssignment(prop)) store(prop.initializer);
        else if (isShorthandProperty(prop)) store(prop.name);
        else if (isSpreadAssignment(prop)) {
          const written = writtenNames(n.properties.slice(i + 1));
          const type = typeOf(prop.expression);
          const held = type === undefined ? undefined : objectsIn(type);
          if (held?.every((name) => written.has(name)) !== true) store(prop.expression);
        }
      }
    } else if (isNewExpression(n)) {
      for (const a of n.arguments ?? []) store(a);
    } else if (isCallExpression(n)) {
      if (n.expression.kind === SyntaxKind.SuperKeyword) {
        for (const a of n.arguments) store(a, true);
      } else if (
        isPropertyAccessExpression(n.expression) &&
        ARRAY_MUTATORS.has(n.expression.name.text) &&
        callsArrayMethod(n.expression, reader)
      ) {
        for (const a of n.arguments) store(a);
        if (n.expression.name.text === 'fill' && n.arguments[0] !== undefined) {
          const v = bare(n.arguments[0]);
          if (objectLike(v) && newObject(v, reader))
            out.push({
              node: n,
              store: { type: typeOf(v), ofDefault },
              text:
                `"${text(n)}" puts one object in every element, and the elements are then one ` +
                `object. One object under two names is not supported yet (change 0142, stage ` +
                `3). Build each element in a loop.`,
            });
        }
      }
    }
  };
  eachOwn(body, storesIn);
  ofDefault = true;
  for (const { initializer } of fn.parameters)
    if (initializer !== undefined) eachOwn(initializer, storesIn);

  const absent = (t: TypeNode | undefined): boolean => t !== undefined && isUnionTypeNode(t);
  eachOwn(body, (n) => {
    if (!isCallExpression(n)) return;
    n.arguments.forEach((a, i) => {
      const root = rootOf(a);
      if ((root === undefined && !rootIsThis(a)) || !writesArgument(n, i, sourceFile)) return;
      const callees = calleesOf(n);
      const absentAt = (k: number): boolean => callees.some((c) => absent(c.parameters[k]?.type));
      const mine = root === undefined ? undefined : namesOfOneObject(root.name, body, sourceFile);
      n.arguments.forEach((b, j) => {
        if (j === i || !objectLike(b) || newObject(b, reader)) return;
        if (
          isPlainPlace(a, sourceFile) &&
          isPlainPlace(b, sourceFile) &&
          !absentAt(i) &&
          !absentAt(j)
        )
          return;
        const hit = (m: Node): boolean =>
          (isIdentifier(m) && mine?.(m) === true) ||
          (m.kind === SyntaxKind.ThisKeyword && mine === undefined) ||
          m.forEachChild(hit) === true;
        const shown = n.expression.getText(sourceFile);
        if (choicesOf(b).some(hit) && !out.some((o) => o.node === n))
          out.push({
            node: n,
            pairing: true,
            text:
              `This call hands the object "${root?.name.text ?? 'this'}" names to "${shown}" twice, and ` +
              `"${shown}" writes one of the two: one object under two names, which is not ` +
              `supported yet (change 0142, stage 2). Pass two objects, or give the function one ` +
              `parameter for it.`,
          });
      });
    });
  });

  eachOwn(body, (n) => {
    if (!isVariableDeclaration(n) || !isIdentifier(n.name) || n.initializer === undefined) return;
    const list = n.parent;
    if (isVariableDeclarationList(list) && isForOfStatement(list.parent)) return;
    const from = aliasedCall(n)?.argument ?? bare(n.initializer);
    if (isCallExpression(from) || !objectLike(from) || isHeldApart(n)) return;
    if (!isPlainPlace(from, sourceFile) && !namesFieldThroughChain(n, from, reader)) return;
    const name = n.name.getText(sourceFile);
    const held = isUnion(typeOf(from)) ? 'value' : 'object';
    for (const { node } of replacedWhileNamed(n, from, body, reader, objectLike)) {
      if (out.some((o) => o.node === node)) continue;
      out.push({
        node,
        text: within(node, n)
          ? `"${name}" names "${text(from)}", and its own declaration puts another ${held} there. ` +
            `That is not supported yet (change 0142, stage 2). Put the other ${held} there in a ` +
            `statement of its own, before or after this one.`
          : `"${name}" names "${text(from)}", and this statement puts another ${held} there while ` +
            `"${name}" is still used. That is not supported yet (change 0142, stage 2). Read ` +
            `what you need from "${name}" before this statement.`,
      });
    }
  });
  return out;
}
