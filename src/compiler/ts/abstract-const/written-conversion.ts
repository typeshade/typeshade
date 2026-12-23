import type { Node } from 'typescript/ast';
import { callsConstructor } from './constructor-callee.js';

const WRITTEN_CONVERSION =
  /^(f32|f16|f64|i32|u32|bool|vec[234]([fiuh]|f64)|mat[234](x[234])?[fh])$/;
export const TYPED_BUILTIN =
  /^(__f64ToI32|f32|f16|f64|i32|u32|bool|vec[234]([fiuh]|f64)?|mat[234](x[234])?[fh]?|array)$/;

const TYPED_CONSTRUCTOR =
  /^(f32|f16|f64|i32|u32|bool|vec[234]([fiuh]|f64)?|mat[234](x[234])?[fh]?)$/;

export const writtenConversion = (n: Node): boolean =>
  callsConstructor(n, WRITTEN_CONVERSION) ||
  (callsConstructor(n, TYPED_CONSTRUCTOR) && n.typeArguments !== undefined);
