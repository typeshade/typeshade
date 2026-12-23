import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isPrefixUnaryExpression,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { nodeRunTable } from '../source-file/run-state.js';
import { constantValue } from './constant-value.js';
import { declarationOf } from './declaration-of.js';
import { kindlessSource } from './kindless-source.js';
import { reassignedAnywhere } from './reassigned-anywhere.js';
import { untypedConstant } from './typed-node.js';
import { BITWISE, skipParenNodes, writtenBitTree, writtenTypeText } from './written-syntax.js';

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
