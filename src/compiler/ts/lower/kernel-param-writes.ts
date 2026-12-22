// Implements: Rule 8.23 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { objectWrites } from '../object-reference/written.js';

export function refuseKernelParamWrites(
  funcs: readonly FuncDecl[],
  writes: ReadonlyMap<string, ReadonlySet<string>>,
  nodeOf: (fn: string) => ts.Node | undefined,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const f of funcs) {
    if (f.kernel !== true) continue;
    const node = nodeOf(f.name);
    if (node === undefined || !ts.isFunctionDeclaration(node) || node.body === undefined) continue;
    for (const p of f.params) {
      const hostArray = p.type.kind === 'array' && p.type.size === undefined;
      if (hostArray || writes.get(f.name)?.has(p.name) !== true) continue;
      const declared = node.parameters.find(
        (q) => ts.isIdentifier(q.name) && q.name.text === p.name,
      );
      for (const { at } of objectWrites(p.name, declared, node.body, sourceFile).members) {
        diagnostics.push(
          makeDiagnostic(
            sourceFile,
            at,
            `Cannot write through parameter "${p.name}" of a kernel function: the host's ` +
              `object is not written back after the call yet (change 0142, stage 2). Write ` +
              `into an array<T> parameter, or return a new value.`,
            TS_CODES.ASSIGN_TARGET,
          ),
        );
      }
    }
  }
}
