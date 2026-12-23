import type { SourceFile } from 'typescript/ast';
import { reasonKey, type rewriteDerivatives } from '../../../core/passes/derivative-rewrite.js';
import type { UniformityViolation } from '../../../core/passes/uniformity.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';
import { entryDeclaration } from './entry-declaration.js';
import { uniformityMessage, unreachedMessage } from './uniformity.js';

export function uniformityDiagnostic(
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
