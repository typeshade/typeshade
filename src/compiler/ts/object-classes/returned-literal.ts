import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText } from '../context.js';
import { literalClassByName } from './registry.js';

const isLiteralClass = (type: ShaderType, sourceFile: ts.SourceFile): boolean =>
  type.kind === 'struct' && literalClassByName(sourceFile, type.name) !== undefined;

export const retypesAsResult = (expr: Expr, ret: ShaderType, sourceFile: ts.SourceFile): boolean =>
  expr.op === 'construct' &&
  ret.kind === 'struct' &&
  expr.type.kind === 'struct' &&
  !isLiteralClass(expr.type, sourceFile);

export function returnedLiteralRefusal(
  expr: Expr,
  ret: ShaderType,
  fn: string,
  sourceFile: ts.SourceFile,
): string | undefined {
  if (ret.kind !== 'struct' || !isLiteralClass(expr.type, sourceFile)) return undefined;
  const shown = authorTypeText(ret);
  return (
    `Function "${fn}" returns an object literal with a method, a getter or a setter as its ` +
    `result "${shown}", and such a literal does not convert to "${shown}", which is not ` +
    `supported. Write the members of "${shown}" as fields of the literal.`
  );
}
