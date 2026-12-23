import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import { reasonKey, rewriteDerivatives } from '../../../core/passes/derivative-rewrite.js';
import { uniformityViolations, type UniformityViolation } from '../../../core/passes/uniformity.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';
import type { sequenceEffects } from '../sequence.js';
import { calleesAsWritten } from './callees-as-written.js';
import { entryDeclaration } from './entry-declaration.js';
import { uniformityMessage, unreachedMessage } from './uniformity.js';

export function checkDerivativeUniformity(
  sourceFile: SourceFile,
  funcs: FuncDecl[],
  shape: () => ModuleDecl,
  builtIfs: ReturnType<typeof sequenceEffects>,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const rewrite = rewriteDerivatives(shape(), {
    builtIfs,
    calleeText: calleesAsWritten(sourceFile, funcs),
  });
  if (rewrite.module.funcs !== funcs) funcs.splice(0, funcs.length, ...rewrite.module.funcs);
  const calleeText = calleesAsWritten(sourceFile, funcs);
  for (const v of uniformityViolations(shape(), { builtIfs: rewrite.builtIfs, calleeText })) {
    diagnostics.push(uniformityDiagnostic(sourceFile, v, rewrite));
  }
}

function uniformityDiagnostic(
  sourceFile: SourceFile,
  violation: UniformityViolation,
  { unreached }: Pick<ReturnType<typeof rewriteDerivatives>, 'unreached'>,
): TsCompilerDiagnostic {
  return diagnosticAtSpan(
    sourceFile,
    violation.span,
    entryDeclaration(sourceFile, violation.fn),
    violation.kind === 'derivative'
      ? unreachedMessage(violation, unreached.get(reasonKey(violation)) ?? { kind: 'other' })
      : uniformityMessage(violation),
    TS_CODES.UNIFORMITY,
  );
}
