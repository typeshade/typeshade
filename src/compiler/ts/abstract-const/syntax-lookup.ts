import { SyntaxKind } from 'typescript/ast';
import type { CallExpression, Expression, Identifier, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassElement,
  isConditionalExpression,
  isElementAccessExpression,
  isExpression,
  isIdentifier,
  isNewExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isReturnStatement,
  isSourceFile,
  isStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { callsConstructor } from './constructor-callee.js';

const identifiersOf = fileRunTable<Map<string, Identifier[]>>();

export function nodeSpanning(sourceFile: SourceFile, start: number, end: number): Node | undefined {
  let found: Node | undefined;
  const visit = (n: Node): void => {
    if (found !== undefined || n.getStart(sourceFile) > start || n.getEnd() < end) return;
    if (n.getStart(sourceFile) === start && n.getEnd() === end) found = n;
    else n.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  return found;
}

const ARM_MISMATCH = /^(?:Ternary|select) arm type mismatch/;

export function floatPositionOperands(at: Node, message: string): Expression[] {
  if (isReturnStatement(at)) return at.expression === undefined ? [] : [at.expression];
  if (isVariableDeclaration(at)) return at.initializer === undefined ? [] : [at.initializer];
  if (isBinaryExpression(at)) return [at.left, at.right];
  if (isConditionalExpression(at) && ARM_MISMATCH.test(message)) return [at.whenTrue, at.whenFalse];
  if (isCallExpression(at) || isNewExpression(at)) return [...(at.arguments ?? [])];
  if (isExpression(at) && isCallExpression(at.parent)) return [...at.parent.arguments];
  return [];
}

export function nodeAtOffset(sourceFile: SourceFile, offset: number): Node | undefined {
  let found: Node | undefined;
  const visit = (n: Node): void => {
    if (n.getStart(sourceFile) <= offset && offset < n.getEnd()) {
      if (n.getStart(sourceFile) === offset) found = n;
      n.forEachChild(visit);
    }
  };
  sourceFile.forEachChild(visit);
  return found;
}

export function isTypedConstructor(call: CallExpression): boolean {
  if (callsConstructor(call, /^(vec[234]|mat[234]x[234])[uifh]$/)) return true;
  return (
    callsConstructor(call, /^(vec[234]|mat[234]x[234])$/) && (call.typeArguments?.length ?? 0) > 0
  );
}

export function identifiersNamed(sourceFile: SourceFile, name: string): readonly Identifier[] {
  let index = identifiersOf.get(sourceFile);
  if (index === undefined) {
    const found = new Map<string, Identifier[]>();
    const visit = (k: Node): void => {
      if (isIdentifier(k)) {
        const list = found.get(k.text);
        if (list === undefined) found.set(k.text, [k]);
        else list.push(k);
      }
      k.forEachChild(visit);
    };
    visit(sourceFile);
    identifiersOf.set(sourceFile, (index = found));
  }
  return index.get(name) ?? [];
}

export const isMemberName = (id: Identifier): boolean =>
  isPropertyAccessExpression(id.parent) && id.parent.name === id;

export function skipParenUp(n: Node): Node {
  let u = n;
  while (isParenthesizedExpression(u.parent)) u = u.parent;
  return u;
}

export function regionOf(node: Node, sourceFile: SourceFile): readonly [number, number] {
  let n: Node = node;
  while (
    n.parent !== undefined &&
    !isSourceFile(n.parent) &&
    !(isStatement(n) && !isBlock(n)) &&
    !isClassElement(n)
  ) {
    n = n.parent;
  }
  return [n.getStart(sourceFile), n.getEnd()];
}

export function inIntegerSlot(leaf: Node, within: Node): boolean {
  for (let n: Node = leaf; n !== within && n.parent !== undefined; n = n.parent) {
    const up = n.parent;
    if (isElementAccessExpression(up) && up.argumentExpression === n) return true;
    if (
      isBinaryExpression(up) &&
      up.right === n &&
      (up.operatorToken.kind === SyntaxKind.LessThanLessThanToken ||
        up.operatorToken.kind === SyntaxKind.GreaterThanGreaterThanToken ||
        up.operatorToken.kind === SyntaxKind.GreaterThanGreaterThanGreaterThanToken)
    )
      return true;
    if (up === within) break;
  }
  return false;
}
