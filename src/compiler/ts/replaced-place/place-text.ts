import ts from 'typescript';
import type { SourceSpan } from '../../../core/ir/span.js';

const isAssignment = (kind: ts.SyntaxKind): boolean =>
  kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;

function bare(e: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(e) ? bare(e.expression) : e;
}

function targetOf(node: ts.Node): ts.Expression | undefined {
  if (ts.isBinaryExpression(node) && isAssignment(node.operatorToken.kind)) return bare(node.left);
  const steps =
    ts.isPostfixUnaryExpression(node) ||
    (ts.isPrefixUnaryExpression(node) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken));
  return steps ? bare(node.operand) : undefined;
}

const isPart = (e: ts.Expression): boolean =>
  ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e);

function holdsCall(node: ts.Node): boolean {
  return ts.isCallExpression(node) || (ts.forEachChild(node, holdsCall) ?? false);
}

function targetsIn(node: ts.Node, found: ts.Expression[]): void {
  if (ts.isBlock(node) || ts.isFunctionLike(node)) return;
  const target = targetOf(node);
  if (target !== undefined && isPart(target) && holdsCall(node)) found.push(target);
  ts.forEachChild(node, (child) => targetsIn(child, found));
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

export function writtenPlaceText(
  sourceFile: ts.SourceFile,
  span: SourceSpan | undefined,
): string | undefined {
  const node = span === undefined ? undefined : nodeAt(sourceFile, span);
  if (node === undefined) return undefined;
  const found: ts.Expression[] = [];
  if (ts.isForStatement(node))
    for (const part of [node.initializer, node.incrementor]) {
      if (part !== undefined) targetsIn(part, found);
    }
  else targetsIn(node, found);
  if (found.length !== 1) return undefined;
  const printer = ts.createPrinter({ removeComments: true });
  return printer.printNode(ts.EmitHint.Expression, found[0]!, sourceFile).replace(/\s*\n\s*/g, ' ');
}
