import { SyntaxKind } from 'typescript/ast';
import type {
  AsteriskToken,
  BinaryExpression,
  Expression,
  ForInStatement,
  ForOfStatement,
  Node,
  SourceFile,
} from 'typescript/ast';
import {
  canHaveModifiers,
  findAncestor,
  isArrayLiteralExpression,
  isAwaitExpression,
  isBinaryExpression,
  isElementAccessExpression,
  isForInStatement,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isParameterDeclaration,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isSpreadElement,
  isTaggedTemplateExpression,
  isVariableDeclaration,
  isVariableStatement,
  isYieldExpression,
} from 'typescript/ast/is';
import type { TsCompilerDiagnostic } from '../../compiler/ts/source-file.js';
import { TS_CODES } from '../../compiler/ts/codes.js';
import { cycleMembersOf } from '../../compiler/ts/diagnostic.js';
import { STRICT_MODE_NAMES } from '../../compiler/ts/semantic/strict-mode.js';
import { nodeAtPosition } from '../positions.js';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection/erasing-operators.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from '../types.js';
import { binaryExpressionAt, binaryExpressionOfOperatorError } from './gpu-brand.js';
import { NO_VALUE_SYMBOLS } from './refusal-tables.js';
import { spanEnd, spanOfNode, within } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';
import { unparenthesized } from './unparenthesized.js';
import { ruleCodeOf } from './rule-code.js';
import { STRICT_MODE_CODES } from './code-sets.js';
import { subjectOf } from './subject.js';
import { initializerBehind } from './failed-calls.js';

export interface Refusals {
  readonly whole: readonly TypeshadeTextSpan[];
  readonly vars: readonly TypeshadeTextSpan[];
}

export function namespaceStatementsRefused(
  sourceFile: SourceFile,
  compilerErrors: readonly TypeshadeDiagnostic[],
): TypeshadeTextSpan[] {
  const out: TypeshadeTextSpan[] = [];
  const visit = (node: Node): void => {
    if (isModuleBlock(node)) {
      for (const stmt of node.statements) {
        const span = spanOfNode(stmt, sourceFile);
        const refused = compilerErrors.some(
          (e) =>
            e.code === TS_CODES.TOP_LEVEL &&
            e.span.start === span.start &&
            e.span.length === span.length,
        );
        if (refused) out.push(span);
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return out;
}

const MISSING_GLOBAL_TYPE = 2318;

function needsHostGlobal(node: Node): boolean {
  return (
    isAwaitExpression(node) ||
    isYieldExpression(node) ||
    isTaggedTemplateExpression(node) ||
    (isForOfStatement(node) && node.awaitModifier !== undefined) ||
    (isFunctionLike(node) &&
      ((node as { asteriskToken?: AsteriskToken }).asteriskToken !== undefined ||
        (canHaveModifiers(node) &&
          (node.getModifiers()?.some((m) => m.kind === SyntaxKind.AsyncKeyword) ?? false))))
  );
}

function initializerNamedAt(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
): Expression | undefined {
  if (ruleCodeOf(context, diagnostic) !== 2322) return undefined;
  for (
    let node: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
    node !== undefined;
    node = node.parent
  ) {
    if (isPropertyDeclaration(node) || isParameterDeclaration(node)) {
      return node.name.getStart(context.sourceFile) === diagnostic.span.start
        ? node.initializer
        : undefined;
    }
  }
  return undefined;
}

function forAwaitHeadAt(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const loop = findAncestor(
    nodeAtPosition(context.sourceFile, diagnostic.span.start),
    (n): n is ForOfStatement | ForInStatement =>
      (isForOfStatement(n) && n.awaitModifier !== undefined) || isForInStatement(n),
  );
  if (loop === undefined) return false;
  const whole = spanOfNode(loop, context.sourceFile);
  return (
    spanEnd(diagnostic.span) <= loop.statement.getStart(context.sourceFile) &&
    compilerErrors.some((e) => e.span.start === whole.start && e.span.length === whole.length)
  );
}

function restOfRefusedTarget(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const rest = findAncestor(
    nodeAtPosition(context.sourceFile, diagnostic.span.start),
    isSpreadElement,
  );
  if (rest === undefined || !isArrayLiteralExpression(rest.parent)) return false;
  const target = spanOfNode(rest.parent, context.sourceFile);
  return compilerErrors.some(
    (e) =>
      e.code === TS_CODES.ASSIGN_TARGET &&
      e.span.start === target.start &&
      e.span.length === target.length,
  );
}

export function repeatsRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  refusals: Refusals,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  if (refusals.whole.some((span) => within(diagnostic.span, span))) return true;
  const subject = subjectOf(context, diagnostic) ?? initializerNamedAt(context, diagnostic);
  if (subject !== undefined) {
    const judged = spanOfNode(subject, context.sourceFile);
    if (refusals.whole.some((span) => within(span, judged))) return true;
  }
  if (forAwaitHeadAt(context, diagnostic, compilerErrors)) return true;
  if (restOfRefusedTarget(context, diagnostic, compilerErrors)) return true;
  if (diagnostic.code === MISSING_GLOBAL_TYPE) {
    let found = false;
    const visit = (node: Node): void => {
      if (found) return;
      if (needsHostGlobal(node)) {
        const span = spanOfNode(node, context.sourceFile);
        found = compilerErrors.some((error) => within(span, error.span));
        if (found) return;
      }
      node.forEachChild(visit);
    };
    visit(context.sourceFile);
    return found;
  }
  if (diagnostic.code === 2403) return refusals.vars.some((span) => within(diagnostic.span, span));
  if (diagnostic.code === 2454 && context.checker !== undefined) {
    const name = nodeAtPosition(context.sourceFile, diagnostic.span.start);
    const declaration = isIdentifier(name)
      ? context.checker.getSymbolAtLocation(name)?.valueDeclaration?.resolve()
      : undefined;
    if (declaration === undefined || !isVariableDeclaration(declaration)) return false;
    const statement = declaration.parent.parent;
    if (!isVariableStatement(statement)) return false;
    const span = spanOfNode(statement, context.sourceFile);
    return refusals.vars.some((v) => v.start === span.start && v.length === span.length);
  }
  return false;
}

export function isResultOfRefusedCycle(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  cycles: readonly TsCompilerDiagnostic[],
): boolean {
  if (ruleCodeOf(context, diagnostic) !== 7023) return false;
  let declaration: Node | undefined = nodeAtPosition(context.sourceFile, diagnostic.span.start);
  while (
    declaration !== undefined &&
    !(
      isFunctionDeclaration(declaration) ||
      isMethodDeclaration(declaration) ||
      isGetAccessorDeclaration(declaration)
    )
  ) {
    declaration = declaration.parent;
  }
  if (declaration === undefined) return false;
  const start = declaration.getStart(context.sourceFile);
  const length = declaration.getWidth(context.sourceFile);
  return cycles.some((cycle) =>
    cycleMembersOf(cycle).some((m) => m.start === start && m.length === length),
  );
}

export function repeatsStrictModeRefusal(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const text = (span: TypeshadeTextSpan): string =>
    context.sourceFile.text.slice(span.start, spanEnd(span));
  const refused = new Set(
    compilerErrors
      .filter((e) => e.code === TS_CODES.RESERVED_NAME && STRICT_MODE_NAMES.has(text(e.span)))
      .map((e) => text(e.span)),
  );
  if (typeof diagnostic.code === 'number' && STRICT_MODE_CODES.has(diagnostic.code)) {
    return refused.has(text(diagnostic.span));
  }
  const checker = context.checker;
  if (checker === undefined || !context.sourceFile.text.includes('arguments')) return false;
  const subject = subjectOf(context, diagnostic);
  const region = subject === undefined ? diagnostic.span : spanOfNode(subject, context.sourceFile);
  let found = false;
  const visit = (node: Node): void => {
    if (
      found ||
      node.getEnd() <= region.start ||
      node.getStart(context.sourceFile) >= spanEnd(region)
    ) {
      return;
    }
    if (isIdentifier(node) && node.text === 'arguments') {
      const span = spanOfNode(node, context.sourceFile);
      // Why: TypeScript gives a function's own `arguments` object a symbol with no declaration.
      const symbol = checker.getSymbolAtLocation(node);
      found =
        within(span, region) &&
        symbol !== undefined &&
        symbol.declarations.length === 0 &&
        (refused.has('arguments') ||
          compilerErrors.some(
            (e) =>
              e.code === TS_CODES.UNKNOWN_NAME &&
              e.span.start === span.start &&
              e.span.length === span.length,
          ));
      return;
    }
    node.forEachChild(visit);
  };
  visit(context.sourceFile);
  return found;
}

export function readsDeclarationAsValue(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  compilerErrors: readonly TypeshadeDiagnostic[],
): boolean {
  const checker = context.checker;
  if (checker === undefined) return false;
  const reads = compilerErrors.filter((e) => {
    if (e.code !== TS_CODES.UNKNOWN_NAME && e.code !== TS_CODES.UNSUPPORTED) return false;
    const node = nodeAtPosition(context.sourceFile, e.span.start);
    if (!isIdentifier(node) || node.getEnd() !== spanEnd(e.span)) return false;
    const symbol = checker.getSymbolAtLocation(node);
    return symbol !== undefined && (symbol.flags & NO_VALUE_SYMBOLS) !== 0;
  });
  if (reads.length === 0) return false;
  const subject = operationOf(context, diagnostic) ?? subjectOf(context, diagnostic);
  const region = subject === undefined ? diagnostic.span : spanOfNode(subject, context.sourceFile);
  return reads.some((read) => within(read.span, region) || within(read.span, diagnostic.span));
}

function operationOf(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
): BinaryExpression | undefined {
  if (diagnostic.code === 2447) return binaryExpressionOfOperatorError(context, diagnostic.span);
  if (diagnostic.code !== 2362 && diagnostic.code !== 2363) return undefined;
  const binary = binaryExpressionAt(context, diagnostic.span);
  if (binary === undefined) return undefined;
  const operand = diagnostic.code === 2362 ? binary.left : binary.right;
  const start = diagnostic.span.start;
  return start >= operand.getStart(context.sourceFile) && start < operand.getEnd()
    ? binary
    : undefined;
}

function isRefusedOperation(
  context: DiagnosticFilterContext,
  node: Expression,
  refusals: readonly TypeshadeDiagnostic[],
): boolean {
  const refusedAt = (at: Node): boolean => {
    const span = spanOfNode(at, context.sourceFile);
    return refusals.some((r) => r.span.start === span.start && r.span.length === span.length);
  };
  if (isPrefixUnaryExpression(node)) return refusedAt(node);
  if (!isBinaryExpression(node)) return false;
  if (refusedAt(node)) return true;
  const op = node.operatorToken.kind;
  const atOperand =
    (op >= SyntaxKind.FirstCompoundAssignment && op <= SyntaxKind.LastCompoundAssignment) ||
    op === SyntaxKind.LessThanLessThanToken ||
    op === SyntaxKind.GreaterThanGreaterThanToken;
  return atOperand && (refusedAt(node.left) || refusedAt(node.right));
}

function fromRefusedOperation(
  context: DiagnosticFilterContext,
  value: Expression,
  refusals: readonly TypeshadeDiagnostic[],
  seen: Set<Node> = new Set(),
): boolean {
  const inner = unparenthesized(value);
  if (seen.has(inner)) return false;
  seen.add(inner);
  const from = (e: Expression): boolean => fromRefusedOperation(context, e, refusals, seen);
  if (isRefusedOperation(context, inner, refusals)) return true;
  if (isIdentifier(inner)) {
    const initializer = initializerBehind(context, inner);
    return initializer !== undefined && from(initializer);
  }
  if (isPropertyAccessExpression(inner) || isElementAccessExpression(inner)) {
    return from(inner.expression);
  }
  if (isBinaryExpression(inner) && ERASING_OPERATORS.has(inner.operatorToken.kind)) {
    return from(inner.left) || from(inner.right);
  }
  if (isPrefixUnaryExpression(inner) && ERASING_UNARY_OPERATORS.has(inner.operator)) {
    return from(inner.operand);
  }
  return false;
}

export function isAboutRefusedOperation(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  refusals: readonly TypeshadeDiagnostic[],
): boolean {
  if (refusals.length === 0) return false;
  const subject = operationOf(context, diagnostic) ?? subjectOf(context, diagnostic);
  return subject !== undefined && fromRefusedOperation(context, subject, refusals);
}
