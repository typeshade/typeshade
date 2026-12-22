import ts from 'typescript';
import type { SourceSpan } from '../../../core/ir/span.js';

const isAssignment = (kind: ts.SyntaxKind): boolean =>
  kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;

function bare(e: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(e) ? bare(e.expression) : e;
}

interface Written {
  readonly place: ts.Expression;
  readonly value: ts.Expression | undefined;
}

function writeOf(node: ts.Node): Written | undefined {
  if (ts.isBinaryExpression(node) && isAssignment(node.operatorToken.kind))
    return { place: bare(node.left), value: node.right };
  const steps =
    ts.isPostfixUnaryExpression(node) ||
    (ts.isPrefixUnaryExpression(node) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken));
  return steps ? { place: bare(node.operand), value: undefined } : undefined;
}

const isPart = (e: ts.Expression): e is ts.PropertyAccessExpression | ts.ElementAccessExpression =>
  ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e);

function mayRunCode(node: ts.Node | undefined): boolean {
  if (node === undefined) return false;
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) return true;
  return ts.isPropertyAccessExpression(node) || (ts.forEachChild(node, mayRunCode) ?? false);
}

function indexMayRunCode(place: ts.Expression): boolean {
  const e = bare(place);
  if (!isPart(e)) return false;
  return (
    (ts.isElementAccessExpression(e) && mayRunCode(e.argumentExpression)) ||
    indexMayRunCode(e.expression)
  );
}

function writesIn(node: ts.Node, found: Written[]): void {
  if (ts.isBlock(node) || ts.isFunctionLike(node)) return;
  const write = writeOf(node);
  if (write !== undefined && isPart(write.place)) found.push(write);
  ts.forEachChild(node, (child) => writesIn(child, found));
}

function nodeAt(sourceFile: ts.SourceFile, span: SourceSpan): ts.Node | undefined {
  const end = span.start + span.length;
  const visit = (node: ts.Node): ts.Node | undefined => {
    if (node.getStart(sourceFile) > span.start || node.end < end) return undefined;
    if (node.getStart(sourceFile) === span.start && node.end === end) return node;
    return ts.forEachChild(node, visit);
  };
  return ts.forEachChild(sourceFile, visit);
}

export function isPlainWrite(sourceFile: ts.SourceFile, span: SourceSpan | undefined): boolean {
  const node = span === undefined ? undefined : nodeAt(sourceFile, span);
  if (node === undefined) return false;
  const e = ts.isExpressionStatement(node) ? bare(node.expression) : node;
  const write = writeOf(e);
  return write !== undefined && isPart(write.place);
}

export function writtenPlaceText(
  sourceFile: ts.SourceFile,
  span: SourceSpan | undefined,
): string | undefined {
  const node = span === undefined ? undefined : nodeAt(sourceFile, span);
  if (node === undefined) return undefined;
  const found: Written[] = [];
  if (ts.isForStatement(node))
    for (const part of [node.initializer, node.incrementor]) {
      if (part !== undefined) writesIn(part, found);
    }
  else writesIn(node, found);
  const running = found.filter((w) => mayRunCode(w.value) || indexMayRunCode(w.place));
  if (running.length !== 1) return undefined;
  const printer = ts.createPrinter({ removeComments: true });
  return printer
    .printNode(ts.EmitHint.Expression, running[0]!.place, sourceFile)
    .replace(/\s*\n\s*/g, ' ');
}
