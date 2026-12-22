import type ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import { authorTypeText, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CaptureKey } from '../../file-functions.js';
import { retargetIntLitCtx } from '../../lit-coerce.js';
import { logicalTypeKey as typeKey } from '../../optional.js';
import { closureUse, type LocalFunctionLike } from '../closures.js';
import { isLocalDefaults, unsupportedDefaultOf } from '../param-defaults.js';
import { pushDiag } from '../push-diag.js';
import type { CaptureBinding } from './captures.js';
import { declaresFunction } from './model.js';

function checkDefaultTypes(
  stub: FuncDecl,
  scope: LoweringScope,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (!isLocalDefaults(stub)) return;
  for (const [i, param] of stub.params.entries()) {
    const node = unsupportedDefaultOf(stub, i);
    if (node === undefined) continue;
    const want = param.type;
    const mark = scope.hoistMark();
    const lowered = scope.lower.expression(node, sourceFile, scope, [], want);
    scope.takeHoisted(mark);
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

const namesWrittenIn = (node: ts.Node): ReadonlySet<CaptureKey> =>
  new Set(
    closureUse(node as LocalFunctionLike, declaresFunction).captures.map((c): CaptureKey => c.decl),
  );

export function enterLocalFunctionScope(
  captures: readonly CaptureBinding[],
  scope: LoweringScope,
  stub: FuncDecl,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  const written = captures.length === 0 ? undefined : namesWrittenIn(node);
  for (const c of captures) {
    const named = c.byName && written?.has(c.key) === true && !scope.hasInCurrent(c.binding.name);
    const ir = c.binding.irName ?? c.binding.name;
    const stored = scope.define(named ? c.binding : { ...c.binding, name: `#${ir}`, irName: ir });
    scope.bindDeclaration(c.key, stored);
  }
  checkDefaultTypes(stub, scope, sourceFile, diagnostics);
}
