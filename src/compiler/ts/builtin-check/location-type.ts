import type { Node, SourceFile } from 'typescript/ast';
import { type ShaderType } from '../../../core/ir/types.js';
import { isIntegerVarying } from '../../../core/passes/varying-interpolate.js';
import { authorTypeText } from '../context.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';
import { refuseFunctionValueAt } from '../function-values/refusals.js';
import { logicalTypeKey as typeKey } from '../optional.js';

export function checkLocationType(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  name: string,
  type: ShaderType,
  interpolate?: string,
): void {
  if (interpolate !== undefined && isIntegerVarying(type) && !/^flat\b/.test(interpolate)) {
    diagnostics.push(
      makeDiagnostic(
        sourceFile,
        node,
        `"${name}" is "${authorTypeText(type)}" at a location, so its interpolation is "flat"; ` +
          `"${interpolate}" is not one an integer has. Drop the interpolate option — it is ` +
          `derived from the type — or send an f32.`,
        TS_CODES.TYPE_MISMATCH,
      ),
    );
    return;
  }
  if (refuseFunctionValueAt(diagnostics, sourceFile, node, name, type)) return;
  if (type.kind === 'f64' || type.kind === 'vec64') return;
  const ok =
    (type.kind === 'scalar' && type.scalar !== 'bool') ||
    (type.kind === 'vec' && type.elem !== 'bool');
  if (ok) return;
  diagnostics.push(
    makeDiagnostic(
      sourceFile,
      node,
      `"${name}" is at a location and is "${authorTypeText(type)}"; a value passed between stages ` +
        `is a numeric scalar or a numeric vector. ` +
        (typeKey(type) === 'bool' || (type.kind === 'vec' && type.elem === 'bool')
          ? 'Send a u32 and compare it.'
          : 'Send its components as separate locations.'),
      TS_CODES.TYPE_MISMATCH,
    ),
  );
}
