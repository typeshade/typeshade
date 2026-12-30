// Implements: Rule 7.10 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { fileRunTable } from '../source-file/run-state.js';

type Check = (funcs: readonly FuncDecl[]) => readonly TsCompilerDiagnostic[];

const CHECKS = fileRunTable<Map<Node, Check[]>>();

export function deferRefusal(sourceFile: SourceFile, node: Node, check: Check): void {
  const byNode = CHECKS.get(sourceFile) ?? new Map<Node, Check[]>();
  CHECKS.set(sourceFile, byNode.set(node, [...(byNode.get(node) ?? []), check]));
}

export function refuseDeferred(
  funcs: readonly FuncDecl[],
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const checks of CHECKS.get(sourceFile)?.values() ?? []) {
    for (const check of checks) {
      const refusal = check(funcs);
      if (refusal.length === 0) continue;
      diagnostics.push(...refusal);
      break;
    }
  }
}
