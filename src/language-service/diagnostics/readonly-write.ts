import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isBinaryExpression,
  isElementAccessExpression,
  isNonNullExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { TS_CODES } from '../../compiler/ts/codes.js';
import type { TypeshadeDiagnostic } from '../types.js';
import { spanEnd, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';

const MUTATING_MEMBER_OF_READONLY =
  /^Property '(push|fill|pop|shift|unshift|splice|sort|reverse|copyWithin)' does not exist on type 'readonly /;

function isReadonlyWriteReport(diagnostic: TypeshadeDiagnostic): boolean {
  if (diagnostic.source !== 'typescript') return false;
  if (diagnostic.code === 2542 || diagnostic.code === 2540) return true;
  return diagnostic.code === 2339 && MUTATING_MEMBER_OF_READONLY.test(diagnostic.message);
}

function innermostAt(sourceFile: SourceFile, position: number): Node {
  let found: Node = sourceFile;
  const visit = (node: Node): void => {
    if (position < node.getStart(sourceFile) || position >= node.getEnd()) return;
    found = node;
    node.forEachChild(visit);
  };
  sourceFile.forEachChild(visit);
  return found;
}

function targetRootStart(sourceFile: SourceFile, position: number): number | undefined {
  let node: Node | undefined = innermostAt(sourceFile, position);
  while (
    node !== undefined &&
    !isPropertyAccessExpression(node) &&
    !isElementAccessExpression(node)
  ) {
    node = node.parent;
  }
  if (node === undefined) return undefined;
  let top: Node = node;
  while (
    (isPropertyAccessExpression(top.parent) || isElementAccessExpression(top.parent)) &&
    top.parent.expression === top
  ) {
    top = top.parent;
  }
  let root: Expression = top as Expression;
  while (isPropertyAccessExpression(root) || isElementAccessExpression(root)) {
    root = root.expression;
  }
  return root.getStart(sourceFile);
}

const LOGICAL_ASSIGNMENTS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
]);

function isRefusedWriteForm(sourceFile: SourceFile, position: number): boolean {
  let top: Node | undefined = innermostAt(sourceFile, position);
  while (top !== undefined && !isPropertyAccessExpression(top) && !isElementAccessExpression(top)) {
    top = top.parent;
  }
  if (top === undefined) return false;
  while (
    (isPropertyAccessExpression(top.parent) || isElementAccessExpression(top.parent)) &&
    top.parent.expression === top
  ) {
    top = top.parent;
  }
  const assignment = top.parent;
  if (
    isBinaryExpression(assignment) &&
    assignment.left === top &&
    LOGICAL_ASSIGNMENTS.has(assignment.operatorToken.kind)
  ) {
    return true;
  }
  let inner: Expression = top as Expression;
  while (
    isPropertyAccessExpression(inner) ||
    isElementAccessExpression(inner) ||
    isNonNullExpression(inner)
  ) {
    if (isNonNullExpression(inner)) return true;
    inner = inner.expression;
  }
  return false;
}

function refusesTheSameWrite(
  context: DiagnosticFilterContext,
  error: TypeshadeDiagnostic,
  diagnostic: TypeshadeDiagnostic,
): boolean {
  if (error.code === TS_CODES.CONST_ASSIGN) {
    return (
      within(diagnostic.span, error.span) ||
      targetRootStart(context.sourceFile, diagnostic.span.start) === error.span.start
    );
  }
  if (
    error.code === TS_CODES.UNSUPPORTED &&
    / writes "[^"]+", which this shader may only read\./.test(error.message) &&
    diagnostic.span.start === spanEnd(error.span) + 1
  ) {
    return true;
  }
  return (
    (error.code === TS_CODES.UNSUPPORTED || error.code === TS_CODES.ASSIGN_TARGET) &&
    targetRootStart(context.sourceFile, diagnostic.span.start) === error.span.start &&
    isRefusedWriteForm(context.sourceFile, diagnostic.span.start)
  );
}

export function repeatsReadonlyWrite(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (!isReadonlyWriteReport(diagnostic)) return false;
  return compilerErrors.some((error) => refusesTheSameWrite(context, error, diagnostic));
}
