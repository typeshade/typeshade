import ts from 'typescript';
import { calleeAt } from './callee-at.js';
import { declarationOf } from './declaration-of.js';
import { returnsOf, skipParenNodes, writtenResultText, writtenTypeText } from './written-syntax.js';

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

type Callback = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

function constCallee(f: ts.Identifier): Callback | undefined {
  const c = calleeAt(f.text, f);
  if (c === undefined || ts.isFunctionDeclaration(c)) return c;
  const list = c.parent.parent;
  return ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0
    ? c
    : undefined;
}

function callbackOf(callback: ts.Expression): Callback | undefined {
  const f = skipParenNodes(callback);
  if (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) return f;
  return ts.isIdentifier(f) ? constCallee(f) : undefined;
}

function rootName(target: ts.Expression): string | undefined {
  let e: ts.Expression = target;
  for (;;) {
    if (
      ts.isParenthesizedExpression(e) ||
      ts.isNonNullExpression(e) ||
      ts.isAsExpression(e) ||
      ts.isSatisfiesExpression(e) ||
      ts.isTypeAssertionExpression(e) ||
      ts.isPropertyAccessExpression(e) ||
      ts.isElementAccessExpression(e)
    ) {
      e = e.expression;
    } else {
      return ts.isIdentifier(e) ? e.text : undefined;
    }
  }
}

function targetNames(target: ts.Node, into: string[]): void {
  if (ts.isArrayLiteralExpression(target) || ts.isObjectLiteralExpression(target)) {
    target.forEachChild((c) => targetNames(c, into));
  } else if (ts.isSpreadElement(target) || ts.isSpreadAssignment(target)) {
    targetNames(target.expression, into);
  } else if (ts.isPropertyAssignment(target)) {
    targetNames(target.initializer, into);
  } else if (ts.isShorthandPropertyAssignment(target)) {
    into.push(target.name.text);
  } else if (ts.isBinaryExpression(target)) {
    targetNames(target.left, into);
  } else if (ts.isExpression(target)) {
    into.push(rootName(target) ?? '');
  }
}

function writtenTargets(n: ts.Node): string[] {
  const names: string[] = [];
  if (
    ts.isBinaryExpression(n) &&
    n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  ) {
    targetNames(n.left, names);
  } else if (
    (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
    (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
  ) {
    targetNames(n.operand, names);
  } else if (
    (ts.isForOfStatement(n) || ts.isForInStatement(n)) &&
    !ts.isVariableDeclarationList(n.initializer)
  ) {
    targetNames(n.initializer, names);
  }
  return names;
}

const reduceMembers = new WeakMap<ts.SourceFile, boolean>();

function declaresReduce(sourceFile: ts.SourceFile): boolean {
  const known = reduceMembers.get(sourceFile);
  if (known !== undefined) return known;
  let found = false;
  const walk = (n: ts.Node): void => {
    const name = (n as { name?: ts.Node }).name;
    if (!ts.isPropertyAccessExpression(n) && name !== undefined && ts.isIdentifier(name)) {
      found ||= name.text === 'reduce';
    }
    if (!found) n.forEachChild(walk);
  };
  walk(sourceFile);
  reduceMembers.set(sourceFile, found);
  return found;
}

function opaqueCall(n: ts.Node): boolean {
  if (!(ts.isCallExpression(n) || ts.isNewExpression(n)) || (n.arguments ?? []).length === 0) {
    return false;
  }
  const callee = skipParenNodes(n.expression);
  if (ts.isPropertyAccessExpression(callee)) {
    return callee.name.text !== 'reduce' || declaresReduce(n.getSourceFile());
  }
  if (!ts.isIdentifier(callee)) return true;
  const f = calleeAt(callee.text, callee);
  if (f !== undefined) return writtenResultText(f, n.getSourceFile()) === undefined;
  return declarationOf(callee.text, callee) !== undefined;
}

function callbackReadable(f: Callback, receiver: ts.Expression): boolean {
  if (f.body === undefined || f.parameters.length > 4) return false;
  const kept = new Set<string>();
  for (const p of f.parameters) {
    if (!ts.isIdentifier(p.name) || p.initializer !== undefined || p.dotDotDotToken) return false;
    kept.add(p.name.text);
  }
  const owner = rootName(receiver);
  if (owner !== undefined) kept.add(owner);
  let readable = true;
  const walk = (n: ts.Node): void => {
    if (writtenTargets(n).some((name) => name === '' || kept.has(name)) || opaqueCall(n)) {
      readable = false;
    }
    if (readable) n.forEachChild(walk);
  };
  walk(f.body);
  return readable;
}

export function reduceReads(
  call: ts.Expression,
  receiverMember: ts.Node | 'value' | undefined,
): readonly ts.Expression[] | 'unproven' | undefined {
  if (
    !ts.isCallExpression(call) ||
    !ts.isPropertyAccessExpression(call.expression) ||
    call.expression.name.text !== 'reduce'
  ) {
    return undefined;
  }
  const [callback, initial, ...rest] = call.arguments;
  const typedStart = receiverMember === 'value' || (initial !== undefined && typedNode(initial));
  if (typeof receiverMember === 'object' || !typedStart) return undefined;
  const receiver = call.expression.expression;
  const f = callback === undefined || rest.length > 0 ? undefined : callbackOf(callback);
  if (f?.body === undefined || !callbackReadable(f, receiver)) return 'unproven';
  const returns = ts.isBlock(f.body) ? returnsOf(f.body) : [f.body];
  return [...returns, receiver, ...(initial === undefined ? [] : [initial])];
}
