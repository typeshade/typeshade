import type ts from 'typescript';
import type { Expr } from '../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { LoweringScope } from '../context.js';
import { makeDiagnostic } from '../diagnostic.js';
import { TS_CODES } from '../codes.js';
import { constCallOutsideDomain, constF32OutOfRange } from '../loop-bound.js';

export function f32RangeSentence(text: string, value: number): string {
  return (
    `"${text}" is about ${String(Number(value.toPrecision(3)))}, outside the ` +
    `range of f32 (about ±3.4e38), and there is no wider type here for it to take.`
  );
}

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
  const past = constF32OutOfRange(call, scope);
  if (past !== undefined) {
    diagnostics.push(
      makeDiagnostic(sourceFile, node, f32RangeSentence(text, past), TS_CODES.TYPE_MISMATCH),
    );
    return true;
  }
  return false;
}
