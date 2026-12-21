import type { CallExpression, SourceFile } from 'typescript/ast';
import { isIdentifier } from 'typescript/ast/is';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { captureArguments } from '../local-functions/captures.js';
import { skipParens } from './return-checks.js';

export type HandedSignature = { params: readonly ShaderType[]; ret: ShaderType };

export function handedSignatures(
  fnAt: ReadonlySet<number>,
  node: CallExpression,
  captures: ReadonlyMap<string, readonly CaptureKey[]>,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): Map<number, HandedSignature> {
  const named = new Map<number, HandedSignature>();
  for (const i of fnAt) {
    const arg = node.arguments[i];
    const x = arg === undefined ? undefined : skipParens(arg);
    if (x === undefined || !isIdentifier(x)) continue;
    const decl = scope.resolveCallee(x.text);
    if (decl === undefined) continue;
    if (captureArguments(decl, x.text, x, sourceFile, scope, []) === undefined) continue;
    if (!scope.calleeReady(decl, x, sourceFile, diagnostics)) continue;
    const captured = captures.get(decl.name)?.length ?? 0;
    named.set(i, { params: decl.params.slice(captured).map((p) => p.type), ret: decl.ret });
  }
  return named;
}
