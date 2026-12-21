import type { Node, SourceFile } from 'typescript/ast';
import { isCallExpression } from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../core/ir/nodes.js';

export function calleesAsWritten(
  sourceFile: SourceFile,
  funcs: readonly FuncDecl[],
): (call: Extract<Expr, { op: 'call' }>) => string | undefined {
  let calls: Map<string, string> | undefined;
  const byName = new Map(funcs.map((f) => [f.name, f]));
  const textOf = (start: number, length: number): string =>
    sourceFile.text.slice(start, start + length).replace(/\s+/g, '');
  return (call) => {
    if (call.span !== undefined) {
      if (calls === undefined) {
        const index = new Map<string, string>();
        const visit = (node: Node): void => {
          if (isCallExpression(node)) {
            const start = node.getStart(sourceFile);
            const callee = node.expression;
            const at = callee.getStart(sourceFile);
            index.set(`${start}:${node.getEnd() - start}`, textOf(at, callee.getEnd() - at));
          }
          node.forEachChild(visit);
        };
        visit(sourceFile);
        calls = index;
      }
      const written = calls.get(`${call.span.start}:${call.span.length}`);
      if (written !== undefined) return written;
    }
    const name = byName.get(call.fn)?.nameSpan;
    return name === undefined ? undefined : textOf(name.start, name.length);
  };
}
