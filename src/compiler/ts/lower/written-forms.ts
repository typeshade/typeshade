import ts from 'typescript';
import { ATOMIC_INTRINSICS, isAtomicIntrinsic } from '../../../core/intrinsics.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authoredText } from '../abstract-const/authored-text.js';
import { calleeAt } from '../abstract-const/callee-at.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { skipParenNodes } from '../abstract-const/written-syntax.js';
import { functionValueSignature } from '../function-values/registry.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { checkWritten, quoted, type WrittenSite } from './written-check.js';
import { atomicElementOf } from './written-lowered.js';
import {
  arrayShape,
  elementShape,
  scalarShape,
  shapeOfType,
  writtenTypeNode,
  type WrittenShape,
} from './written-shape.js';

export function checkConstructor(
  node: ts.CallExpression | ts.NewExpression,
  site: WrittenSite,
): boolean {
  const callee = node.expression;
  if (ts.isNewExpression(node) || !ts.isIdentifier(callee)) return false;
  const vector = /^vec[234]([iu])?$/.exec(callee.text);
  if (vector === null || calleeAt(callee.text, callee) !== undefined) return false;
  const suffix = vector[1];
  const named = node.typeArguments?.[0];
  const element =
    suffix === undefined ? shapeOfType(named) : scalarShape(suffix === 'i' ? 'i32' : 'u32');
  const shown = suffix === undefined ? `${callee.text}<${named?.getText() ?? ''}>` : callee.text;
  const place = { own: `a component of "${shown}"`, elements: `a component of "${shown}"` };
  for (const arg of node.arguments) {
    if (!ts.isSpreadElement(arg)) checkWritten(arg, element, place, site);
  }
  return true;
}

export function checkAtomic(
  node: ts.CallExpression | ts.NewExpression,
  site: WrittenSite,
): boolean {
  const callee = node.expression;
  if (!ts.isIdentifier(callee) || !isAtomicIntrinsic(callee.text)) return false;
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

function isValueCall(callee: ts.Expression, site: WrittenSite): boolean {
  if (ts.isIdentifier(callee)) return declarationOf(callee.text, callee) !== undefined;
  if (!ts.isPropertyAccessExpression(callee)) return true;
  const receiver = loweredTypeOf(site.sourceFile, callee.expression);
  if (receiver !== undefined) return receiver.kind === 'struct';
  return callee.expression.getText() !== 'Math';
}

export function checkLoweredCall(
  node: ts.CallExpression | ts.NewExpression,
  site: WrittenSite,
): void {
  const callee = node.expression;
  const signature = functionValueSignature(loweredTypeOf(site.sourceFile, callee));
  if (signature === undefined && !isValueCall(callee, site)) return;
  const name = ts.isPropertyAccessExpression(callee)
    ? callee.name.text
    : authoredText(skipParenNodes(callee));
  node.arguments?.forEach((arg, i) => {
    const type =
      signature === undefined ? loweredTypeOf(site.sourceFile, arg) : signature.params[i];
    const own = `argument ${String(i + 1)} of "${name}"`;
    checkWritten(arg, shapeOfLowered(type), { own, elements: `the elements of ${own}` }, site);
  });
}

export function checkAssertion(node: ts.AsExpression, site: WrittenSite): void {
  const shape = shapeOfType(node.type);
  if (shape?.kind !== 'scalar') return;
  const place = 'the type assertion';
  checkWritten(node.expression, shape, { own: place, elements: place }, site);
}

export function checkBinding(
  node: ts.VariableDeclaration | ts.PropertyDeclaration,
  site: WrittenSite,
): void {
  const pattern = node.name;
  const shape = shapeOfType(writtenTypeNode(node));
  const value = node.initializer;
  if (value === undefined || shape === undefined) return;
  const given = skipParenNodes(value);
  if (!ts.isArrayBindingPattern(pattern) || !ts.isArrayLiteralExpression(given)) return;
  pattern.elements.forEach((binding, i) => {
    const element = given.elements[i];
    if (element === undefined || ts.isOmittedExpression(binding)) return;
    if (!ts.isIdentifier(binding.name) || binding.dotDotDotToken !== undefined) return;
    const index = ts.factory.createNumericLiteral(i);
    const before = site.refused.size;
    checkWritten(element, elementShape(shape, index), quoted(binding.name.text), site);
    if (site.refused.size > before) site.unsettled.add(binding);
  });
}
