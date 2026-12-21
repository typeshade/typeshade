import { ts } from '../../compiler/ts/api/index.js';
import { ERASING_OPERATORS, ERASING_UNARY_OPERATORS } from '../projection.js';
import type { TypeshadeDiagnostic, TypeshadeTextSpan } from '../types.js';
import { spanOfNode } from './spans.js';
import type { DiagnosticFilterContext } from './types.js';
import { unparenthesized } from './unparenthesized.js';
import { argumentAt, calleeCallAt } from './call-sites.js';
import { CALL_CODES, UNTYPED_CODES } from './code-sets.js';
import { subjectOf } from './subject.js';

export function callOf(
  context: DiagnosticFilterContext,
  span: TypeshadeTextSpan,
): ts.CallExpression | undefined {
  return argumentAt(context, span)?.call ?? calleeCallAt(context, span);
}

function failedAt(
  context: DiagnosticFilterContext,
  node: ts.Node,
  failures: readonly TypeshadeDiagnostic[],
): boolean {
  const span = spanOfNode(node, context.sourceFile);
  return failures.some(
    (failure) =>
      typeof failure.code === 'number' &&
      UNTYPED_CODES.has(failure.code) &&
      failure.span.start === span.start &&
      failure.span.length === span.length,
  );
}

export function initializerBehind(
  context: DiagnosticFilterContext,
  name: ts.Identifier,
): ts.Expression | undefined {
  const declaration = context.checker?.getSymbolAtLocation(name)?.valueDeclaration;
  return declaration !== undefined &&
    ts.isVariableDeclaration(declaration) &&
    declaration.type === undefined
    ? declaration.initializer
    : undefined;
}

function overloaded(context: DiagnosticFilterContext, call: ts.CallExpression): boolean {
  const callee = context.checker?.getTypeAtLocation(call.expression);
  return callee !== undefined && callee.getCallSignatures().length > 1;
}

function typedFromFailure(
  context: DiagnosticFilterContext,
  value: ts.Expression,
  failures: readonly TypeshadeDiagnostic[],
  seen: Set<ts.Node> = new Set(),
): boolean {
  const inner = unparenthesized(value);
  if (seen.has(inner)) return false;
  seen.add(inner);
  const from = (e: ts.Expression): boolean => typedFromFailure(context, e, failures, seen);
  if (failedAt(context, inner, failures)) return true;
  if (ts.isIdentifier(inner)) {
    const initializer = initializerBehind(context, inner);
    return initializer !== undefined && from(initializer);
  }
  if (ts.isPropertyAccessExpression(inner)) {
    return failedAt(context, inner.name, failures) || from(inner.expression);
  }
  if (ts.isElementAccessExpression(inner)) return from(inner.expression);
  if (ts.isCallExpression(inner)) {
    return (
      failures.some(
        (failure) =>
          typeof failure.code === 'number' &&
          CALL_CODES.has(failure.code) &&
          callOf(context, failure.span) === inner,
      ) ||
      from(inner.expression) ||
      (overloaded(context, inner) && inner.arguments.some(from))
    );
  }
  if (ts.isBinaryExpression(inner) && ERASING_OPERATORS.has(inner.operatorToken.kind)) {
    return from(inner.left) || from(inner.right);
  }
  if (ts.isPrefixUnaryExpression(inner) && ERASING_UNARY_OPERATORS.has(inner.operator)) {
    return from(inner.operand);
  }
  return false;
}

export function isKnockOn(
  context: DiagnosticFilterContext,
  diagnostic: TypeshadeDiagnostic,
  typescript: readonly TypeshadeDiagnostic[],
): boolean {
  const subject = subjectOf(context, diagnostic);
  if (subject === undefined) return false;
  const failures = typescript.filter((other) => other !== diagnostic && other.severity === 'error');
  return typedFromFailure(context, subject, failures);
}
