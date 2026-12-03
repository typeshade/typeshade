import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { LoweringScope } from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { moduleRunTimeSentence } from './module-run-time-sentence.js';
import { constCallOutsideDomain, constF32OutOfRange } from '../loop-bound.js';

export function refuseConstCall(
  call: Expr & { op: 'call' },
  display: string,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  const text = node.getText(sourceFile);
  const moduleKind = scope.moduleScopeKind();
  if (moduleKind !== undefined) return false;
  const outside =
    moduleKind !== undefined ? constCallOutsideDomain(call.fn, call.args, scope) : undefined;
  if (outside !== undefined) {
    const where = outside.index >= 0 ? `in .${'xyzw'[outside.index]!}, ` : '';
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        `"${text}" is outside the domain of ${display}: ${where}${outside.why}. ` +
          `A module ${moduleKind} with such a call is not supported yet. The call compiles inside a ` +
          'function, where it is evaluated when the shader runs.',
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return true;
  }
  if (moduleKind !== undefined && constF32OutOfRange(call, scope) !== undefined) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        moduleRunTimeSentence(text, moduleKind),
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return true;
  }
  return false;
}
