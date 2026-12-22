import {
  type ElementAccessExpression,
  type Expression,
  type Node,
  type PropertyAccessExpression,
  type SourceFile,
  SyntaxKind,
} from 'typescript/ast';
import {
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isElementAccessExpression,
  isExpression,
  isForStatement,
  isFunctionLike,
  isNewExpression,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import type { SourceSpan } from '../../../core/ir/span.js';

const COMMENT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

const isAssignment = (kind: SyntaxKind): boolean =>
  kind >= SyntaxKind.FirstAssignment && kind <= SyntaxKind.LastAssignment;

function bare(e: Expression): Expression {
  return isParenthesizedExpression(e) ? bare(e.expression) : e;
}

interface Written {
  readonly place: Expression;
  readonly value: Expression | undefined;
}

function writeOf(node: Node): Written | undefined {
  if (isBinaryExpression(node) && isAssignment(node.operatorToken.kind))
    return { place: bare(node.left), value: node.right };
  const steps =
    isPostfixUnaryExpression(node) ||
    (isPrefixUnaryExpression(node) &&
      (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken));
  return steps ? { place: bare(node.operand), value: undefined } : undefined;
}

const isPart = (e: Expression): e is PropertyAccessExpression | ElementAccessExpression =>
  isPropertyAccessExpression(e) || isElementAccessExpression(e);

function mayRunCode(node: Node | undefined): boolean {
  if (node === undefined) return false;
  if (isCallExpression(node) || isNewExpression(node)) return true;
  return isPropertyAccessExpression(node) || (node.forEachChild(mayRunCode) ?? false);
}

function indexMayRunCode(place: Expression): boolean {
  const e = bare(place);
  if (!isPart(e)) return false;
  return (
    (isElementAccessExpression(e) && mayRunCode(e.argumentExpression)) ||
    indexMayRunCode(e.expression)
  );
}

function writesIn(node: Node, found: Written[]): void {
  if (isBlock(node) || isFunctionLike(node)) return;
  const write = writeOf(node);
  if (write !== undefined && isPart(write.place)) found.push(write);
  node.forEachChild((child) => writesIn(child, found));
}

function nodeAt(sourceFile: SourceFile, span: SourceSpan): Node | undefined {
  const end = span.start + span.length;
  const visit = (node: Node): Node | undefined => {
    if (node.getStart(sourceFile) > span.start || node.end < end) return undefined;
    if (node.getStart(sourceFile) === span.start && node.end === end) return node;
    return node.forEachChild(visit);
  };
  return sourceFile.forEachChild(visit);
}

function textOf(place: Expression, sourceFile: SourceFile): string {
  const e = bare(place);
  if (isPropertyAccessExpression(e))
    return `${textOf(e.expression, sourceFile)}.${e.name.getText(sourceFile)}`;
  if (isElementAccessExpression(e))
    return `${textOf(e.expression, sourceFile)}[${textOf(e.argumentExpression, sourceFile)}]`;
  return e.getText(sourceFile).replace(COMMENT, ' ').replace(/\s+/g, ' ');
}

export function writtenPlaceText(
  sourceFile: SourceFile,
  span: SourceSpan | undefined,
): string | undefined {
  const node = span === undefined ? undefined : nodeAt(sourceFile, span);
  if (node === undefined) return undefined;
  const placeOfPattern = isExpression(node) ? bare(node) : undefined;
  if (placeOfPattern !== undefined && isPart(placeOfPattern))
    return textOf(placeOfPattern, sourceFile);
  const found: Written[] = [];
  if (isForStatement(node))
    for (const part of [node.initializer, node.incrementor]) {
      if (part !== undefined) writesIn(part, found);
    }
  else writesIn(node, found);
  const running = found.filter((w) => mayRunCode(w.value) || indexMayRunCode(w.place));
  return running.length === 1 ? textOf(running[0]!.place, sourceFile) : undefined;
}
