import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { nodeRunTable } from '../source-file/run-state.js';
import { constantValue } from './constant-value.js';
import { declarationOf } from './declaration-of.js';
import { kindlessSource } from './kindless-source.js';
import { reassignedAnywhere } from './reassigned-anywhere.js';
import { identifiersNamed } from './syntax-lookup.js';
import { untypedConstant } from './typed-node.js';
import {
  BITWISE,
  scalarOfTypeText,
  skipParenNodes,
  writtenBitTree,
  writtenTypeText,
} from './written-syntax.js';

const constants = nodeRunTable<Node, { readonly value: number | undefined }>();

export function constNumber(node: Expression): number | undefined {
  const known = constants.get(node);
  if (known !== undefined) return known.value;
  const value = constantValue(node, (id) => untypedConstant(id)?.initializer);
  constants.set(node, { value });
  return value;
}

export function isTreeOperand(e: Expression): boolean {
  const n = skipParenNodes(e);
  if (writtenBitTree(n) || kindlessSource(n)) return true;
  if (!isIdentifier(n)) return false;
  const d = declarationOf(n.text, n);
  return (
    d !== undefined &&
    isVariableDeclaration(d) &&
    writtenTypeText(d, n.getSourceFile()) === undefined &&
    d.initializer !== undefined &&
    !reassignedAnywhere(d) &&
    (writtenBitTree(d.initializer) || constantBitRoot(d.initializer))
  );
}

function constantBitRoot(e: Expression): boolean {
  const n = skipParenNodes(e);
  if (isPrefixUnaryExpression(n)) {
    return n.operator === SyntaxKind.TildeToken && constNumber(n.operand) !== undefined;
  }
  if (!isBinaryExpression(n)) return false;
  const k = n.operatorToken.kind;
  return BITWISE.has(k) && constNumber(n) !== undefined;
}

export function propertyScalar(
  sourceFile: SourceFile,
  name: string,
): ReturnType<typeof scalarOfTypeText> {
  let found: ReturnType<typeof scalarOfTypeText>;
  for (const id of identifiersNamed(sourceFile, name)) {
    const d = id.parent;
    if (!(isPropertyDeclaration(d) || isPropertySignatureDeclaration(d)) || d.name !== id) continue;
    const written = writtenTypeText(d, sourceFile);
    const s = written === undefined ? undefined : scalarOfTypeText(written);
    if (s === undefined || (found !== undefined && found !== s)) return undefined;
    found = s;
  }
  return found;
}
