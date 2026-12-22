import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { kindlessSource } from './kindless-source.js';
import { reassignedAnywhere } from './reassigned-anywhere.js';
import { identifiersNamed } from './syntax-lookup.js';
import { untypedConstant } from './typed-node.js';
import {
  BITWISE,
  constantValue,
  scalarOfTypeText,
  skipParenNodes,
  writtenBitTree,
  writtenTypeText,
} from './written-syntax.js';

export const constNumber = (node: ts.Expression): number | undefined =>
  constantValue(node, (id) => untypedConstant(id)?.initializer);

export function isTreeOperand(e: ts.Expression): boolean {
  const n = skipParenNodes(e);
  if (writtenBitTree(n) || kindlessSource(n)) return true;
  if (!ts.isIdentifier(n)) return false;
  const d = declarationOf(n.text, n);
  return (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    writtenTypeText(d, n.getSourceFile()) === undefined &&
    d.initializer !== undefined &&
    !reassignedAnywhere(d) &&
    (writtenBitTree(d.initializer) || constantBitRoot(d.initializer))
  );
}

function constantBitRoot(e: ts.Expression): boolean {
  const n = skipParenNodes(e);
  if (ts.isPrefixUnaryExpression(n)) {
    return n.operator === ts.SyntaxKind.TildeToken && constNumber(n.operand) !== undefined;
  }
  if (!ts.isBinaryExpression(n)) return false;
  const k = n.operatorToken.kind;
  return BITWISE.has(k) && constNumber(n) !== undefined;
}

export function propertyScalar(
  sourceFile: ts.SourceFile,
  name: string,
): ReturnType<typeof scalarOfTypeText> {
  let found: ReturnType<typeof scalarOfTypeText>;
  for (const id of identifiersNamed(sourceFile, name)) {
    const d = id.parent;
    if (!(ts.isPropertyDeclaration(d) || ts.isPropertySignature(d)) || d.name !== id) continue;
    const written = writtenTypeText(d, sourceFile);
    const s = written === undefined ? undefined : scalarOfTypeText(written);
    if (s === undefined || (found !== undefined && found !== s)) return undefined;
    found = s;
  }
  return found;
}
