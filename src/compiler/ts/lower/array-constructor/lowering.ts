import ts from 'typescript';
import type { TsCompilerDiagnostic } from '../../source-file.js';
import type { LoweringScope } from '../../context.js';
import { TS_CODES } from '../../codes.js';
import { foldConstNumber } from '../../loop-bound.js';
import { lowerExpression } from '../expression.js';
import { push } from '../array-methods/push.js';
import { shortText } from './form.js';

export interface Lowering {
  readonly sourceFile: ts.SourceFile;
  readonly scope: LoweringScope;
  readonly diagnostics: TsCompilerDiagnostic[];
}

export function constantLength(
  form: ts.Node,
  length: ts.Expression,
  { sourceFile, scope, diagnostics }: Lowering,
): number | undefined {
  const written = shortText(form);
  const lowered = lowerExpression(length, sourceFile, scope, diagnostics);
  if (lowered === undefined) return undefined;
  const n = lowered.type.kind === 'scalar' ? foldConstNumber(lowered, scope) : undefined;
  if (n === undefined) {
    return push(
      diagnostics,
      sourceFile,
      length,
      `"${written}" takes its length from "${shortText(length)}", which is no constant, and an ` +
        `array whose length is known only when the shader runs is not supported yet here. ` +
        `Write a constant length: an integer literal or a module constant.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  if (!Number.isInteger(n) || n < 0) {
    return push(
      diagnostics,
      sourceFile,
      length,
      `"${written}" throws a RangeError in JavaScript: its length is ${String(n)}, and a length ` +
        `is a whole number of 0 or more.`,
      TS_CODES.TYPE_MISMATCH,
    );
  }
  if (n === 0) {
    return push(
      diagnostics,
      sourceFile,
      length,
      `"${written}" is an array of length 0, which is not supported yet: a shader array has ` +
        `at least one element.`,
      TS_CODES.UNSUPPORTED,
    );
  }
  return n;
}
