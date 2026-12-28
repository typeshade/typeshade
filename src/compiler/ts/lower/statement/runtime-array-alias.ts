import type { SourceFile, VariableDeclaration } from 'typescript/ast';
import type { Binding, LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import { declaringNode } from '../closures.js';
import { pushDiag } from '../push-diag.js';
import { refuseCapturedRuntimeArray } from '../second-name.js';

export function bindRuntimeArrayAlias(
  decl: VariableDeclaration,
  name: string,
  target: Binding,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (refuseCapturedRuntimeArray(decl, sourceFile, diagnostics)) return;
  try {
    scope.defineAlias(name, target);
    scope.bindDeclaration(declaringNode(decl, name), target);
  } catch (e) {
    pushDiag(
      diagnostics,
      sourceFile,
      decl.name,
      e instanceof Error ? e.message : String(e),
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return;
  }
  scope.recordDeclaration(sourceFile, decl.name, {
    name,
    kind: 'local',
    type: target.type,
    mutable: false,
  });
}
