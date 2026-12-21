import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import { declarationOf } from './declaration-of.js';
import { returnsOf, skipParenNodes, writtenTypeText } from './written-syntax.js';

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

function callbackBodyOf(callback: ts.Expression): ts.ConciseBody | undefined {
  const f = skipParenNodes(callback);
  if (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) return f.body;
  return ts.isIdentifier(f) ? calleeAt(f.text, f)?.body : undefined;
}

export function reduceReads(
  call: ts.Expression,
  receiverMember: ts.Node | 'value' | undefined,
): readonly ts.Expression[] | undefined {
  if (
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression) ||
    call.expression.name.text !== 'reduce'
  ) {
    return undefined;
  }
  const [callback, initial, ...rest] = call.arguments;
  const declaredMethod = typeof receiverMember === 'object';
  const typedStart = receiverMember === 'value' || (initial !== undefined && typedNode(initial));
  if (declaredMethod || callback === undefined || rest.length > 0 || !typedStart) return undefined;
  const body = callbackBodyOf(callback);
  if (body === undefined) return undefined;
  const returns = ts.isBlock(body) ? returnsOf(body) : [body];
  return [...returns, call.expression.expression, ...(initial === undefined ? [] : [initial])];
}
