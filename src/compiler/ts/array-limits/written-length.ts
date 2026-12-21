import { SyntaxKind } from 'typescript/ast';
import type { Node, SourceFile, TypeNode } from 'typescript/ast';
import { isLiteralTypeNode, isNumericLiteral, isPrefixUnaryExpression } from 'typescript/ast/is';
import { arrayT, type ShaderType } from '../../../core/ir/types.js';
import { TS_CODES } from '../codes.js';
import { makeDiagnostic, type TsCompilerDiagnostic } from '../diagnostic.js';
import { bytesSentence } from './limits.js';

const MAX_WRITTEN_LENGTH = 2147483647;

export function writtenLength(nNode: TypeNode | undefined): number | undefined {
  const literal = nNode && isLiteralTypeNode(nNode) ? nNode.literal : undefined;
  if (literal && isNumericLiteral(literal)) return Number(literal.text);
  if (
    literal &&
    isPrefixUnaryExpression(literal) &&
    literal.operator === SyntaxKind.MinusToken &&
    isNumericLiteral(literal.operand)
  )
    return -Number(literal.operand.text);
  return undefined;
}

export function refuseArrayLength(
  n: number | undefined,
  elem: ShaderType | undefined,
  nNode: TypeNode | undefined,
  typeNode: TypeNode,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[] | undefined,
): boolean {
  const refuse = (node: Node, message: string): true => {
    diagnostics?.push(makeDiagnostic(sourceFile, node, message, TS_CODES.UNKNOWN_TYPE));
    return true;
  };
  if (n === undefined) return false;
  if (!Number.isInteger(n) || n < 1 || n > MAX_WRITTEN_LENGTH)
    return refuse(
      nNode ?? typeNode,
      `array<T, ${String(n)}> is not a list. A list's length is a whole number from 1 to ` +
        `${MAX_WRITTEN_LENGTH}; a list whose length the shader does not know is array<T> in storage.`,
    );
  const bytes = elem === undefined ? undefined : bytesSentence(arrayT(elem, n));
  return bytes === undefined
    ? false
    : refuse(typeNode.pos < 0 ? (nNode ?? typeNode) : typeNode, bytes);
}
