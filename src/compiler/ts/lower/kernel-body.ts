// Implements: Rule 3.2 (docs/language-design.md; traced in reqs/).
import type { FuncDecl, Stmt } from '../../../core/ir/nodes.js';
import { respellKernelLocals } from '../../../core/passes/kernel-lower-ir/respell-locals.js';
import { guardKernelBody } from '../../../core/passes/kernel-stores.js';
import type { LoweringScope } from '../context.js';
import { countPushedLengths, pushedParams } from './kernel-push.js';

export function finishKernelBody(
  body: readonly Stmt[],
  params: FuncDecl['params'],
  scope: LoweringScope,
  sourceNames: Map<string, string>,
): Stmt[] {
  const taken = [...scope.sourceNames().keys(), ...scope.calleeTable().keys()];
  const respelled = respellKernelLocals(body, taken, sourceNames);
  return guardKernelBody({
    params,
    body: countPushedLengths(respelled, pushedParams(respelled)),
  });
}
