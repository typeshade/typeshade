import type { SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { withoutHoists } from '../on-trial.js';
import { isLocalDefaults, unsupportedDefaultOf } from '../param-defaults.js';
import { pushDiag } from '../push-diag.js';
import type { CaptureBinding } from './captures.js';

function checkDefaultTypes(
  stub: FuncDecl,
  scope: LoweringScope,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (!isLocalDefaults(stub)) return;
  for (const [i, param] of stub.params.entries()) {
    const node = unsupportedDefaultOf(stub, i);
    if (node === undefined) continue;
    const want = param.type;
    const lowered = withoutHoists(scope, () =>
      scope.lower.expression(node, sourceFile, scope, [], want),
    );
    if (lowered === undefined) continue;
    const fixed = retargetIntLitCtx(lowered, node, want);
    if (typeKey(fixed.type) === typeKey(want)) continue;
    pushDiag(
      diagnostics,
      sourceFile,
      node,
      `The default for "${param.name}" is ${authorTypeText(fixed.type)}, and the ` +
        `parameter is ${authorTypeText(want)}.`,
      TS_CODES.TYPE_MISMATCH,
    );
  }
}

export function enterLocalFunctionScope(
  captures: readonly CaptureBinding[],
  scope: LoweringScope,
  stub: FuncDecl,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  for (const c of captures) {
    const named = c.byName && !scope.hasInCurrent(c.binding.name);
    const ir = c.binding.irName ?? c.binding.name;
    const stored = scope.define(named ? c.binding : { ...c.binding, name: `#${ir}`, irName: ir });
    scope.bindDeclaration(c.key, stored);
  }
  checkDefaultTypes(stub, scope, sourceFile, diagnostics);
}
