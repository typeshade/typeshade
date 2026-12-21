import { ts } from '../../compiler/ts/api/index.js';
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

function innermostAt(sourceFile: ts.SourceFile, position: number): ts.Node {
  let found: ts.Node = sourceFile;
  const visit = (node: ts.Node): void => {
    if (position < node.getStart(sourceFile) || position >= node.getEnd()) return;
    found = node;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(sourceFile, visit);
  return found;
}

function targetRootStart(sourceFile: ts.SourceFile, position: number): number | undefined {
  let node: ts.Node | undefined = innermostAt(sourceFile, position);
  while (
    node !== undefined &&
    !ts.isPropertyAccessExpression(node) &&
    !ts.isElementAccessExpression(node)
  ) {
    node = node.parent;
  }
  if (node === undefined) return undefined;
  let top: ts.Node = node;
  while (
    (ts.isPropertyAccessExpression(top.parent) || ts.isElementAccessExpression(top.parent)) &&
    top.parent.expression === top
  ) {
    top = top.parent;
  }
  let root: ts.Expression = top as ts.Expression;
  while (ts.isPropertyAccessExpression(root) || ts.isElementAccessExpression(root)) {
    root = root.expression;
  }
  return root.getStart(sourceFile);
}

const LOGICAL_ASSIGNMENTS: ReadonlySet<ts.SyntaxKind> = new Set([
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

function isRefusedWriteForm(sourceFile: ts.SourceFile, position: number): boolean {
  let top: ts.Node | undefined = innermostAt(sourceFile, position);
  while (
    top !== undefined &&
    !ts.isPropertyAccessExpression(top) &&
    !ts.isElementAccessExpression(top)
  ) {
    top = top.parent;
  }
  if (top === undefined) return false;
  while (
    (ts.isPropertyAccessExpression(top.parent) || ts.isElementAccessExpression(top.parent)) &&
    top.parent.expression === top
  ) {
    top = top.parent;
  }
  const assignment = top.parent;
  if (
    ts.isBinaryExpression(assignment) &&
    assignment.left === top &&
    LOGICAL_ASSIGNMENTS.has(assignment.operatorToken.kind)
  ) {
    return true;
  }
  let inner: ts.Expression = top as ts.Expression;
  while (
    ts.isPropertyAccessExpression(inner) ||
    ts.isElementAccessExpression(inner) ||
    ts.isNonNullExpression(inner)
  ) {
    if (ts.isNonNullExpression(inner)) return true;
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
