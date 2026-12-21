import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { implicitParameterName, isImplicitParameter } from '../../implicit-parameters.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { stageCallOfFunction } from '../../stage-call.js';
import { writtenDecoratorsOf } from '../../attribute-types.js';

import { functionParams } from '../function-types.js';
import { implicitParameterNames } from '../../implicit-parameters.js';
import { isExportedFunction, type DeclaredFunction } from '../declared-function.js';

export const hasCallerCopies = (node: DeclaredFunction, stub: FuncDecl): boolean =>
  isExportedFunction(node) &&
  stub.kernel !== true &&
  (node.typeParameters?.length ?? 0) === 0 &&
  writtenDecoratorsOf(node).length === 0 &&
  stageCallOfFunction(node) === undefined &&
  functionParams(node).size === 0 &&
  implicitParameterNames(node).length > 0;

export function isHostCopy(
  node: DeclaredFunction,
  plain: FuncDecl,
  bound: ReadonlyMap<string, ShaderType>,
): boolean {
  return node.parameters.every((p, i) => {
    if (!isImplicitParameter(p)) return true;
    const width = bound.get(implicitParameterName(p));
    return width === undefined || typeKey(width) === typeKey(plain.params[i]!.type);
  });
}
