import type { Expression } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { markAbstractRead } from '../abstract-const.js';
import type { Binding } from '../context.js';
import { markUntypedIntegerRead } from '../untyped-integer.js';
import { markInferredRead } from '../use-inference.js';

export function readConstant(binding: Binding, node: Expression): Expr {
  const read: Expr = { op: 'constref', type: binding.type, name: binding.name };
  return markUntypedIntegerRead(markAbstractRead(read, node, binding.abstract), binding);
}

export function readModuleConst(binding: Binding, node: Expression): Expr {
  return markInferredRead(readConstant(binding, node), node, binding.inferred);
}
