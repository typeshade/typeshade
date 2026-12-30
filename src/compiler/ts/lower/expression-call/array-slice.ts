import type { CallExpression, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { TS_CODES } from '../../codes.js';
import { asCopy } from '../../copied-value.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isObjectOrList } from '../../object-type.js';
import { pushDiag } from '../push-diag.js';

type Sized = Expr & { readonly type: ShaderType & { kind: 'array' } };

export const takesSlice = (node: CallExpression, recv: Expr | undefined): recv is Sized =>
  node.arguments.length === 0 && recv?.type.kind === 'array' && recv.type.size !== undefined;

export function lowerSlice(
  node: CallExpression,
  callee: PropertyAccessExpression,
  recv: Sized,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const elem = recv.type.elem;
  if (!isObjectOrList(elem)) return asCopy(recv);
  const list = callee.expression.getText(sourceFile);
  pushDiag(
    diagnostics,
    sourceFile,
    node,
    `"${list}.slice()" gives a new array of the same ` +
      `objects, each one shared with "${list}". Sharing ` +
      `the elements of two arrays is not supported yet (change 0142, stage 3). To copy ` +
      `each element, build the new array in a loop.`,
    TS_CODES.UNSUPPORTED,
  );
  return undefined;
}
