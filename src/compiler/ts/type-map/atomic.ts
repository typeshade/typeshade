import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import type { ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import { makeDiagnostic } from '../diagnostic.js';

export function mapAtomic(
  typeNode: Node,
  elemNode: TypeNode | undefined,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
): ShaderType | undefined {
  const name =
    elemNode !== undefined && isTypeReferenceNode(elemNode) && isIdentifier(elemNode.typeName)
      ? elemNode.typeName.text
      : undefined;
  if (name === 'u32' || name === 'i32' || name === 'vec2u') return { kind: 'atomic', elem: name };
  diagnostics?.push(
    makeDiagnostic(
      sourceFile,
      typeNode,
      'atomic<T> T must be u32, i32 or vec2u.',
      TS_CODES.UNKNOWN_TYPE,
    ),
  );
  return undefined;
}
