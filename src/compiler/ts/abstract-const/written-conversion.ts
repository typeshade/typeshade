import type { Node } from 'typescript/ast';
import { isCallExpression, isIdentifier } from 'typescript/ast/is';
import { calleeAt, declaredLocally } from './callee-at.js';

const WRITTEN_CONVERSION =
  /^(f32|f16|f64|i32|u32|bool|vec[234]([fiuh]|f64)|mat[234](x[234])?[fh])$/;
export const TYPED_BUILTIN =
  /^(__f64ToI32|f32|f16|f64|i32|u32|bool|vec[234]([fiuh]|f64)?|mat[234](x[234])?[fh]?|array)$/;

const TYPED_CONSTRUCTOR =
  /^(f32|f16|f64|i32|u32|bool|vec[234]([fiuh]|f64)?|mat[234](x[234])?[fh]?)$/;

export const writtenConversion = (n: Node): boolean =>
  isCallExpression(n) &&
  isIdentifier(n.expression) &&
  (WRITTEN_CONVERSION.test(n.expression.text) ||
    (n.typeArguments !== undefined && TYPED_CONSTRUCTOR.test(n.expression.text))) &&
  calleeAt(n.expression.text, n) === undefined &&
  !declaredLocally(n.expression.text, n);
