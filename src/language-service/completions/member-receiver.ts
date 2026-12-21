import type { Expression, Node, SourceFile } from "typescript/ast";
import { isPropertyAccessExpression } from "typescript/ast/is";

export function receiverAt(
  sourceFile: SourceFile,
  offset: number,
): Expression | undefined {
  let receiver: Expression | undefined;
  const visit = (node: Node): void => {
    if (node.getFullStart() > offset || node.getEnd() < offset) return;
    if (isPropertyAccessExpression(node) && node.expression.getEnd() < offset) {
      receiver = node.expression;
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return receiver;
}
