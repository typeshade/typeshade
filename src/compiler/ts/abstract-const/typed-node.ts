import { NodeFlags } from 'typescript/ast';
import type { Expression, Identifier, VariableDeclaration } from 'typescript/ast';
import {
  isCallExpression,
  isIdentifier,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { declarationOf } from './declaration-of.js';
import { skipParenNodes, writtenTypeText } from './written-syntax.js';

export function declaredWithoutType(id: Identifier): boolean {
  const d = declarationOf(id.text, id);
  return (
    d !== undefined &&
    isVariableDeclaration(d) &&
    writtenTypeText(d, id.getSourceFile()) === undefined
  );
}

export function untypedConstant(node: Expression): VariableDeclaration | undefined {
  const n = skipParenNodes(node);
  if (!isIdentifier(n)) return undefined;
  const d = declarationOf(n.text, n);
  if (d === undefined || !isVariableDeclaration(d)) return undefined;
  const list = d.parent;
  return isVariableDeclarationList(list) &&
    (list.flags & NodeFlags.Const) !== 0 &&
    writtenTypeText(d, n.getSourceFile()) === undefined
    ? d
    : undefined;
}

export function typedNode(node: Expression): boolean {
  const n = skipParenNodes(node);
  if (isCallExpression(n) && isIdentifier(n.expression)) {
    return /^(i32|u32|f32|f64|vec[234]([iuf]|f64)?)$/.test(n.expression.text);
  }
  if (isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return d !== undefined && writtenTypeText(d, n.getSourceFile()) !== undefined;
  }
  return false;
}
