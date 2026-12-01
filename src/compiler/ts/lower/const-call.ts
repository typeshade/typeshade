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
  const outside = constCallOutsideDomain(call.fn, call.args, scope);
  if (outside !== undefined) {
    const value =
      call.fn === 'pow' && outside.index < 0 && outside.values.length === 2
        ? Math.pow(outside.values[0]!, outside.values[1]!)
        : Number.NaN;
    const where = outside.index >= 0 ? `in .${'xyzw'[outside.index]!}, ` : '';
    const remedy = Number.isFinite(value)
      ? `Write its value, ${String(Number(value.toPrecision(6)))}, instead.`
      : call.fn === 'smoothstep'
        ? 'Give the edges two different values.'
        : 'It has no value to write; change the argument.';
    const when =
      call.fn === 'smoothstep'
        ? 'WGSL refuses two equal constant edges when it creates the shader, whatever x is.'
        : 'WGSL evaluates a call whose arguments are all constant when it creates the shader, ' +
          'and refuses this one.';
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        `"${text}" is outside the domain of ${display}: ${where}${outside.why}. ${when} ${remedy}`,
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
