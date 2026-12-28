import type { FuncDecl, ModuleDecl } from '../../ir/nodes.js';
import type { KernelProof } from '../parallel-loop.js';
import { withElementLocals } from './element-locals.js';
import { respelledKernel, type RespelledKernel } from './respell-locals.js';

export function preparedKernel(
  f: FuncDecl,
  m: ModuleDecl,
  proof: KernelProof,
): RespelledKernel | undefined {
  return respelledKernel(f, m, proof) ?? withElementLocals(f, m, proof);
}
