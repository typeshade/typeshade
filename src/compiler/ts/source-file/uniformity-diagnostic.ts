import type { SourceFile } from 'typescript/ast';
import type { FuncDecl, ModuleDecl } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { reasonKey, rewriteDerivatives } from '../../../core/passes/derivative-rewrite.js';
import { uniformityViolations, type UniformityViolation } from '../../../core/passes/uniformity.js';
import { TS_CODES } from '../codes.js';
import { diagnosticAtSpan, type TsCompilerDiagnostic } from '../diagnostic.js';
import { captureStoresOf } from '../function-values/cells/capture-stores.js';
import { isChosenFunction } from '../function-values/state.js';
import { isUnion } from '../union/registry.js';
import { moduleVarSourceName } from '../module-var-names.js';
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
  const kept = captureStoresOf(sourceFile);
  const source = {
    isCaptureStore: (name: string) => kept.has(name),
    choosesBy: (type: ShaderType) =>
      isUnion(type) ? 'union' : isChosenFunction(sourceFile, type) ? 'function' : undefined,
  };
  const rewrite = rewriteDerivatives(shape(), {
    ...source,
    builtIfs,
    calleeText: calleesAsWritten(sourceFile, funcs),
  });
  if (rewrite.module.funcs !== funcs) funcs.splice(0, funcs.length, ...rewrite.module.funcs);
  const calleeText = calleesAsWritten(sourceFile, funcs);
  const written = new Map((shape().vars ?? []).map((v) => [v.name, moduleVarSourceName(v)]));
  const given = { ...source, builtIfs: rewrite.builtIfs, calleeText };
  for (const v of uniformityViolations(shape(), given)) {
    if (!v.isProven) continue;
    diagnostics.push(uniformityDiagnostic(sourceFile, v, rewrite, source.isCaptureStore, written));
  }
}

function uniformityDiagnostic(
  sourceFile: SourceFile,
  violation: UniformityViolation,
  { unreached }: Pick<ReturnType<typeof rewriteDerivatives>, 'unreached'>,
  isCaptureStore: (name: string) => boolean,
  written: ReadonlyMap<string, string>,
): TsCompilerDiagnostic {
  return diagnosticAtSpan(
    sourceFile,
    violation.span,
    entryDeclaration(sourceFile, violation.fn),
    violation.kind === 'derivative'
      ? unreachedMessage(
          violation,
          unreached.get(reasonKey(violation)) ?? { kind: 'other' },
          isCaptureStore,
          (name) => written.get(name) ?? name,
        )
      : uniformityMessage(violation),
    TS_CODES.UNIFORMITY,
  );
}
