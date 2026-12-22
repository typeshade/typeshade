import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Statement } from 'typescript/ast';
import {
  canHaveModifiers,
  isBigIntLiteral,
  isBinaryExpression,
  isClassDeclaration,
  isEnumDeclaration,
  isEnumMember,
  isExportAssignment,
  isExportDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isNoSubstitutionTemplateLiteral,
  isNumericLiteral,
  isParenthesizedExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isStringLiteral,
  isTypeAliasDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import {
  isAssignment,
  describeNode,
  resolvedDeclaration,
  type EvaluationContext,
  type State,
} from './evaluation-state.js';
import { ACCEPTED_STATEMENT_KINDS, isAccepted } from './accepted-kinds.js';
import { classReason, expressionReason } from './evaluation-free.js';

const PURE_PREFIX = [SyntaxKind.PlusToken, SyntaxKind.MinusToken, SyntaxKind.TildeToken];

function enumInitializerReason(expression: Expression, st: State): string | undefined {
  const { checker } = st.ctx;
  if (
    isNumericLiteral(expression) ||
    isStringLiteral(expression) ||
    isNoSubstitutionTemplateLiteral(expression) ||
    isBigIntLiteral(expression)
  ) {
    return undefined;
  }
  if (isParenthesizedExpression(expression))
    return enumInitializerReason(expression.expression, st);
  if (isPrefixUnaryExpression(expression)) {
    return PURE_PREFIX.includes(expression.operator)
      ? enumInitializerReason(expression.operand, st)
      : describeNode(expression);
  }
  if (isBinaryExpression(expression) && !isAssignment(expression.operatorToken.kind)) {
    return (
      enumInitializerReason(expression.left, st) ?? enumInitializerReason(expression.right, st)
    );
  }
  if (isIdentifier(expression) || isPropertyAccessExpression(expression)) {
    const target = isPropertyAccessExpression(expression) ? expression.name : expression;
    const symbol = checker.getSymbolAtLocation(target);
    const declaration = symbol && resolvedDeclaration(symbol, st);
    if (declaration && isEnumMember(declaration)) return undefined;
  }
  return describeNode(expression);
}

const isAmbient = (statement: Statement): boolean =>
  canHaveModifiers(statement) &&
  (statement.getModifiers()?.some((m) => m.kind === SyntaxKind.DeclareKeyword) ?? false);

function statementReason(statement: Statement, st: State): string | undefined {
  if (!isAccepted(ACCEPTED_STATEMENT_KINDS, statement)) return describeNode(statement);
  if (isAmbient(statement)) return undefined;
  if (
    isFunctionDeclaration(statement) ||
    isTypeAliasDeclaration(statement) ||
    isInterfaceDeclaration(statement) ||
    isExportDeclaration(statement)
  ) {
    return undefined;
  }
  if (isEnumDeclaration(statement)) {
    for (const member of statement.members) {
      const reason = member.initializer && enumInitializerReason(member.initializer, st);
      if (reason) return reason;
    }
    return undefined;
  }
  if (isClassDeclaration(statement)) return classReason(statement, st);
  if (isVariableStatement(statement)) {
    const list = statement.declarationList;
    if ((list.flags & NodeFlags.BlockScoped) !== NodeFlags.Const) {
      return describeNode(statement);
    }
    for (const declaration of list.declarations) {
      if (!isIdentifier(declaration.name) || declaration.initializer === undefined) {
        return describeNode(declaration);
      }
      const reason = expressionReason(declaration.initializer, st);
      if (reason !== undefined) return reason;
    }
    return undefined;
  }
  if (isExportAssignment(statement)) return expressionReason(statement.expression, st);
  return describeNode(statement);
}

export function activeReason(statement: Statement, ctx: EvaluationContext): string | undefined {
  return statementReason(statement, { ctx, visiting: new Set() });
}
