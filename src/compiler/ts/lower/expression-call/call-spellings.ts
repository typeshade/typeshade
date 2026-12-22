import type { Expression } from 'typescript/ast';
import { isArrowFunction, isFunctionExpression, isIdentifier } from 'typescript/ast/is';
import type { LoweringScope } from '../../context.js';
import type { VecCtorElem } from '../constructors.js';

export const TYPE_ARG_ELEM: Readonly<Record<string, VecCtorElem>> = {
  f32: 'f32',
  i32: 'i32',
  u32: 'u32',
  f64: 'f64',
  bool: 'bool',
};

export const SHORT_SUFFIX: Readonly<Record<string, string>> = {
  f32: 'f',
  i32: 'i',
  u32: 'u',
  f64: 'f64',
  bool: 'b',
};

export function isFunctionArgument(arg: Expression, scope: LoweringScope): boolean {
  if (isArrowFunction(arg) || isFunctionExpression(arg)) return true;
  return (
    isIdentifier(arg) &&
    scope.resolve(arg.text) === undefined &&
    (scope.resolveCallee(arg.text) !== undefined || scope.isGenericFunction(arg.text))
  );
}
