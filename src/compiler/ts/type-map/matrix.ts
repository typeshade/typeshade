import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import { matT, type ShaderType } from '../../../core/ir/types.js';
import { TS_CODES, type TsCode } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';

export function matrixTypeOf(
  name: string,
  [cols, rows]: readonly [2 | 3 | 4, 2 | 3 | 4],
  elemArg: TypeNode | undefined,
  node: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
): Extract<ShaderType, { kind: 'mat' }> | undefined {
  const refuse = (message: string, code: TsCode = TS_CODES.UNKNOWN_TYPE): undefined => {
    diagnostics?.push(makeDiagnostic(sourceFile, node, message, code));
    return undefined;
  };
  const elem =
    elemArg && isTypeReferenceNode(elemArg) && isIdentifier(elemArg.typeName)
      ? elemArg.typeName.text
      : undefined;
  if (elem === 'u32' || elem === 'i32' || elem === 'bool') {
    return refuse(
      `${name} is floating-point only (${name}<f32>). WGSL gives matCxR<T> only f32, f16 ` +
        `and AbstractFloat (wgsl.txt:4621), and GLSL ES 3.00 has no integer matrix either.`,
    );
  }
  if (elem === 'f64') {
    if (cols !== rows) {
      return refuse(
        `${name}<f64> has no emulated-double form: the fp64 pass carries a square matrix ` +
          `of doubles only (mat2, mat3, mat4). Declare it ${name} and narrow, or use a ` +
          `square shape.`,
        TS_CODES.MAT_UNSUPPORTED,
      );
    }
    return matT(cols, rows, 'f64');
  }
  if (elem === 'f32' || elem === undefined) return matT(cols, rows);
  return refuse(`${name}<T> T must be f32 or f64.`);
}
