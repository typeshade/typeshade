import type { ArrowFunction, Expression, FunctionExpression, SourceFile } from 'typescript/ast';
import type { Expr } from '../../../core/ir/nodes.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { authorTypeText, type LoweringScope } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { lowerUserCall } from '../lower/expression-misc.js';
import { liftWritten } from '../lower/function-args.js';
import { captureArguments } from '../lower/local-functions/captures.js';

const SHOWN = 'the function called where it is written';

export function callWrittenFunction(
  written: ArrowFunction | FunctionExpression,
  params: readonly ShaderType[],
  at: Expression,
  lowered: readonly Expr[] | undefined,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): Expr | undefined {
  const text = `(${params.map(authorTypeText).join(', ')}) => …`;
  const shape = { params: [...params], ret: undefined, text };
  const decl = liftWritten(written, shape, 'function', scope, sourceFile, diagnostics);
  if (decl === undefined || !scope.calleeReady(decl, written, sourceFile, diagnostics)) {
    return undefined;
  }
  const leading = captureArguments(decl, SHOWN, at, sourceFile, scope, diagnostics);
  if (leading === undefined) return undefined;
  return lowerUserCall(at, decl, sourceFile, scope, diagnostics, {
    shown: SHOWN,
    ...(leading.length > 0 ? { leading } : {}),
    ...(lowered !== undefined ? { lowered, written: lowered.map(() => at) } : {}),
  });
}
