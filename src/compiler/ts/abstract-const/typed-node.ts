import ts from 'typescript';
import { declarationOf } from './declaration-of.js';
import { skipParenNodes, writtenTypeText } from './written-syntax.js';

export function declaredWithoutType(id: ts.Identifier): boolean {
  const d = declarationOf(id.text, id);
  return (
    d !== undefined &&
    ts.isVariableDeclaration(d) &&
    writtenTypeText(d, id.getSourceFile()) === undefined
  );
}

export function untypedConstant(node: ts.Expression): ts.VariableDeclaration | undefined {
  const n = skipParenNodes(node);
  if (!ts.isIdentifier(n)) return undefined;
  const d = declarationOf(n.text, n);
  if (d === undefined || !ts.isVariableDeclaration(d)) return undefined;
  const list = d.parent;
  return ts.isVariableDeclarationList(list) &&
    (list.flags & ts.NodeFlags.Const) !== 0 &&
    writtenTypeText(d, n.getSourceFile()) === undefined
    ? d
    : undefined;
}

export function typedNode(node: ts.Expression): boolean {
  const n = skipParenNodes(node);
  if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
    return /^(i32|u32|f32|vec[234][iuf]?)$/.test(n.expression.text);
  }
  if (ts.isIdentifier(n)) {
    const d = declarationOf(n.text, n);
    return d !== undefined && writtenTypeText(d, n.getSourceFile()) !== undefined;
  }
  return false;
}

export const reduceStatesItsType = (call: ts.Expression, member: unknown): boolean =>
  member === undefined &&
  ts.isCallExpression(call) &&
  ts.isPropertyAccessExpression(call.expression) &&
  call.expression.name.text === 'reduce' &&
  call.arguments.length === 2 &&
  typedNode(call.arguments[1]!);
