import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import { markInferredRead } from '../use-inference.js';
import { inferredFieldOf } from './field-shapes.js';

export function inferredFieldRead(
  read: Expr,
  struct: string,
  field: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
): Expr {
  const inferred = [struct, ...scope.ancestorsOf(struct)]
    .map((name) => inferredFieldOf(sourceFile, name, field))
    .find((value) => value !== undefined);
  return markInferredRead(read, node, inferred);
}
