import type { SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText } from '../context.js';
import { isFunctionValue } from '../function-values/registry.js';
import { wantedFunctionType } from '../function-values/wanted.js';
import { isOptional } from '../optional/registry.js';
import { literalClassByName } from './registry.js';

const isLiteralClass = (type: ShaderType, sourceFile: SourceFile): boolean =>
  type.kind === 'struct' && literalClassByName(sourceFile, type.name) !== undefined;

export const retypesAsResult = (expr: Expr, ret: ShaderType, sourceFile: SourceFile): boolean =>
  expr.op === 'construct' &&
  ret.kind === 'struct' &&
  expr.type.kind === 'struct' &&
  !isFunctionValue(expr.type) &&
  !isFunctionValue(wantedFunctionType(ret)) &&
  !isLiteralClass(expr.type, sourceFile);

export function returnedLiteralRefusal(
  expr: Expr,
  ret: ShaderType,
  fn: string,
  sourceFile: SourceFile,
): string | undefined {
  if (expr.op !== 'construct' || ret.kind !== 'struct' || isOptional(ret)) return undefined;
  if (!isLiteralClass(expr.type, sourceFile) || isLiteralClass(ret, sourceFile)) return undefined;
  return (
    `Function "${fn}" returns an object literal with a method, a getter or a setter as ` +
    `"${authorTypeText(ret)}", which is not supported: such a literal is a type of its own and ` +
    `does not convert to "${authorTypeText(ret)}".`
  );
}
