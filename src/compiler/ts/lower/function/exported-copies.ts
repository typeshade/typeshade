import type { FunctionDeclaration } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { implicitParameterName, isImplicitParameter } from '../../implicit-parameters.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { stageCallOfDeclaration } from '../../stage-call.js';
import { decoratorsOf } from '../function-signature/entry-refusals.js';
import { isExported } from '../function-signature/workgroup.js';
import { functionParams } from '../function-types.js';
import { implicitParameterNames } from '../../implicit-parameters.js';

export const hasCallerCopies = (node: FunctionDeclaration, stub: FuncDecl): boolean =>
  isExported(node) &&
  stub.kernel !== true &&
  (node.typeParameters?.length ?? 0) === 0 &&
  decoratorsOf(node).length === 0 &&
  stageCallOfDeclaration(node) === undefined &&
  functionParams(node).size === 0 &&
  implicitParameterNames(node).length > 0;

export function isHostCopy(
  node: FunctionDeclaration,
  plain: FuncDecl,
  bound: ReadonlyMap<string, ShaderType>,
): boolean {
  return node.parameters.every((p, i) => {
    if (!isImplicitParameter(p)) return true;
    const width = bound.get(implicitParameterName(p));
    return width === undefined || typeKey(width) === typeKey(plain.params[i]!.type);
  });
}
