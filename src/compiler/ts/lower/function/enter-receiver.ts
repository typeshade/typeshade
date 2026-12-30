import type { SourceFile } from 'typescript/ast';
import type { LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { ctorParts, type CtorParts } from '../class-methods/construct.js';
import type { Receiver } from '../class-methods/model.js';
import { defineParamReceiver } from './param-receiver.js';

export function enterReceiver(
  receiver: Receiver | undefined,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Pick<CtorParts, 'prologue' | 'afterBody' | 'storeHanded'> {
  if (receiver === undefined || receiver.mode === 'param') {
    if (receiver !== undefined) defineParamReceiver(scope, receiver.type);
    return { prologue: [], afterBody: [], storeHanded: () => {} };
  }
  if (receiver.mode === 'ctor') scope.setSuperCtor(receiver.superCtor);
  const parts = ctorParts(receiver, scope, sourceFile, diagnostics);
  scope.setAfterSuper(parts.afterSuper);
  return parts;
}
