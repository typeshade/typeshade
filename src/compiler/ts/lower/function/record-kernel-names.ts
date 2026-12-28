import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { LoweringScope } from '../../context.js';
import { kernelSourceNames } from '../../kernel-loops.js';
import { writtenModuleNames } from './written-module-names.js';

export function recordKernelNames(
  stub: FuncDecl,
  scope: LoweringScope,
  sourceFile: SourceFile,
): void {
  if (stub.kernel !== true) return;
  kernelSourceNames.set(stub, {
    locals: new Map(scope.sourceNames()),
    ...writtenModuleNames(scope, sourceFile),
  });
}
