import type { Node, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import { settleF32Origin } from '../chosen-f32/origin.js';
import type { LoweringScope } from '../context.js';
import { literalClassByName } from '../object-classes/registry.js';
import { markInferredRead, type InferredValue } from '../use-inference.js';
import { inferredFieldOf } from './field-shapes.js';

export function inferredFieldUp(
  struct: string,
  field: string,
  sourceFile: SourceFile,
  scope: LoweringScope,
): InferredValue | undefined {
  return [struct, ...scope.ancestorsOf(struct)]
    .map((name) => inferredFieldOf(sourceFile, name, field))
    .find((value) => value !== undefined);
}

export function untypedFieldRead(
  read: Expr,
  struct: string,
  field: string,
  node: Node,
  inferred: InferredValue | undefined,
): Expr {
  const literal = literalClassByName(node.getSourceFile(), struct);
  if (literal?.chosenF32.has(field) === true) return settleF32Origin(read, 'chosen');
  return markInferredRead(read, node, inferred);
}
