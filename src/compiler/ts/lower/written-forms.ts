import type {
  CallExpression,
  NewExpression,
  PropertyDeclaration,
  VariableDeclaration,
} from 'typescript/ast';
import type { Assertion } from '../syntax/wrapper.js';
import {
  isArrayBindingPattern,
  isArrayLiteralExpression,
  isIdentifier,
  isNewExpression,
  isPropertyAccessExpression,
  isSpreadElement,
} from 'typescript/ast/is';
import { ATOMIC_INTRINSICS, isAtomicIntrinsic } from '../../../core/intrinsics.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authoredText } from '../abstract-const/authored-text.js';
import { calleeAt } from '../abstract-const/callee-at.js';
import { skipParenNodes } from '../abstract-const/written-syntax.js';
import { functionValueSignature } from '../function-values/registry.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { checkWritten, quoted, type WrittenSite } from './written-check.js';
import { atomicElementOf } from './written-lowered.js';
import {
  arrayShape,
  shapeAt,
  scalarShape,
  shapeOfType,
  writtenTypeNode,
  type WrittenShape,
} from './written-shape.js';
import { constructorCallee } from '../abstract-const/constructor-callee.js';

export function checkConstructor(node: CallExpression | NewExpression, site: WrittenSite): boolean {
  const callee = node.expression;
  if (isNewExpression(node) || !isIdentifier(callee)) return false;
  const vector = /^vec[234]([iu])?$/.exec(constructorCallee(node) ?? '');
  if (vector === null) return false;
  const suffix = vector[1];
  const named = node.typeArguments?.[0];
  const element =
    suffix === undefined ? shapeOfType(named) : scalarShape(suffix === 'i' ? 'i32' : 'u32');
  const shown = suffix === undefined ? `${callee.text}<${named?.getText() ?? ''}>` : callee.text;
  const place = { own: `a component of "${shown}"`, elements: `a component of "${shown}"` };
  const texts = node.arguments.map((arg) => arg.getText());
  node.arguments.forEach((arg, i) => {
    if (isSpreadElement(arg)) return;
    const twice = texts.indexOf(texts[i]!) !== texts.lastIndexOf(texts[i]!);
    const own = `argument ${String(i + 1)} of "${shown}"`;
    checkWritten(arg, element, twice ? { own, elements: own } : place, site);
  });
  return true;
}

export function checkAtomic(node: CallExpression | NewExpression, site: WrittenSite): boolean {
  const callee = node.expression;
  if (!isIdentifier(callee) || !isAtomicIntrinsic(callee.text)) return false;
  if (calleeAt(callee.text, callee) !== undefined) return false;
  const location = node.arguments?.[0];
  const element = location === undefined ? undefined : atomicElementOf(location);
  if (element === undefined) return true;
  const values = ATOMIC_INTRINSICS[callee.text]?.arity === 3 ? ['compare', 'value'] : ['value'];
  values.forEach((name, i) => {
    const arg = node.arguments?.[i + 1];
    if (arg === undefined) return;
    const own = `"${name}" of "${callee.text}"`;
    checkWritten(arg, scalarShape(element), { own, elements: own }, site);
  });
  return true;
}

function shapeOfLowered(type: ShaderType | undefined): WrittenShape | undefined {
  if (type?.kind === 'array') return arrayShape(shapeOfLowered(type.elem));
  if (type?.kind !== 'scalar') return undefined;
  return type.scalar === 'u32' || type.scalar === 'i32' ? scalarShape(type.scalar) : undefined;
}

export function checkLoweredCall(node: CallExpression | NewExpression, site: WrittenSite): void {
  const callee = node.expression;
  const signature = functionValueSignature(loweredTypeOf(site.sourceFile, callee));
  if (signature === undefined) return;
  const name = isPropertyAccessExpression(callee)
    ? callee.name.text
    : authoredText(skipParenNodes(callee));
  node.arguments?.forEach((arg, i) => {
    const own = `argument ${String(i + 1)} of "${name}"`;
    const shape = shapeOfLowered(signature.params[i]);
    checkWritten(arg, shape, { own, elements: `the elements of ${own}` }, site);
  });
}

export function checkAssertion(node: Assertion, site: WrittenSite): void {
  const shape = shapeOfType(node.type);
  if (shape?.kind !== 'scalar') return;
  const place = 'the type assertion';
  checkWritten(node.expression, shape, { own: place, elements: place }, site);
}

export function checkBinding(
  node: VariableDeclaration | PropertyDeclaration,
  site: WrittenSite,
): void {
  const pattern = node.name;
  const shape = shapeOfType(writtenTypeNode(node));
  const value = node.initializer;
  if (value === undefined || shape === undefined) return;
  const given = skipParenNodes(value);
  if (!isArrayBindingPattern(pattern) || !isArrayLiteralExpression(given)) return;
  pattern.elements.forEach((binding, i) => {
    const element = given.elements[i];
    if (element === undefined || binding.name === undefined) return;
    if (!isIdentifier(binding.name) || binding.dotDotDotToken !== undefined) return;
    const before = site.refused.size;
    checkWritten(element, shapeAt(shape, i), quoted(binding.name.text), site);
    if (site.refused.size > before) site.unsettled.add(binding);
  });
}
