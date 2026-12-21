// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { ts } from '../api/index.js';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { authorTypeText } from '../context.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { isFunctionValue } from './registry.js';

function holdsFunctionValue(t: ShaderType): boolean {
  return t.kind === 'array' ? holdsFunctionValue(t.elem) : isFunctionValue(t);
}

export function refuseFunctionValueAt(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  name: string,
  type: ShaderType,
): boolean {
  if (!holdsFunctionValue(type)) return false;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      `"${name}" is a function value ("${authorTypeText(type)}"), and a function value in a ` +
        `binding, an entry's input or output or a kernel function's input or output is not ` +
        `supported yet: the host layout of a tag and its captures is not written (change ` +
        `0162). Branch on a u32 the host passes.`,
      TS_CODES.UNKNOWN_TYPE,
    ),
  );
  return true;
}

export function refuseFunctionValueEquality(
  op: string,
  t: ShaderType,
  node: ts.Node,
  sourceFile: ts.SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): boolean {
  if (!isFunctionValue(t)) return false;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      `Cannot ${op} ${authorTypeText(t)}: comparing function values is not supported yet ` +
        `(change 0162: a later proposal defines the identity of a closure and its equality). ` +
        `Compare a field the functions share, or the tags the program holds.`,
      TS_CODES.UNKNOWN_TYPE,
    ),
  );
  return true;
}
