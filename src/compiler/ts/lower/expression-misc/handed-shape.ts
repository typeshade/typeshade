import type { Expression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { LoweringScope } from '../../context.js';
import { isCallOrNew } from '../../function-values/arguments.js';
import { functionTypeOf, shapeOf, type FunctionShape } from '../function-types.js';

export function handedShapeOf(
  node: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
): FunctionShape | undefined {
  if (!isCallOrNew(node)) return undefined;
  const callee = node.expression;
  if (!isIdentifier(callee)) return undefined;
  const owner = scope.ownerNode();
  const param = owner?.parameters.find((p) => isIdentifier(p.name) && p.name.text === callee.text);
  const fnType = functionTypeOf(param?.type);
  if (fnType === undefined) return undefined;
  return shapeOf(fnType, sourceFile, []);
}
