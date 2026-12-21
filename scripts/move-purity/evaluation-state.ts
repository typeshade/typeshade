import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Declaration,
  Expression,
  Identifier,
  NewExpression,
  Node,
} from 'typescript/ast';
import {
  isAsExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
} from 'typescript/ast/is';
import { SymbolFlags } from 'typescript/sync';
import type { Checker, Symbol } from 'typescript/sync';
import { kindName } from './accepted-kinds.js';

export interface EvaluationContext {
  readonly checker: Checker;
  isTracked(fileName: string): boolean;
}

export interface State {
  readonly ctx: EvaluationContext;
  readonly visiting: Set<Node>;
}

const REASON_LIMIT = 60;

export function describeNode(node: Node): string {
  const text = node.getText().replace(/\s+/g, ' ');
  return `${kindName(node.kind)} ${text.slice(0, REASON_LIMIT)}`;
}

export const unwrap = (expression: Expression): Expression => {
  let current = expression;
  while (
    isParenthesizedExpression(current) ||
    isAsExpression(current) ||
    isSatisfiesExpression(current) ||
    isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
};

export function calleeName(expression: Expression): string | undefined {
  if (isIdentifier(expression)) return expression.text;
  if (isPropertyAccessExpression(expression) && isIdentifier(expression.name)) {
    const owner = calleeName(expression.expression);
    return owner === undefined ? undefined : `${owner}.${expression.name.text}`;
  }
  return undefined;
}

function rootIdentifier(expression: Expression): Identifier | undefined {
  if (isIdentifier(expression)) return expression;
  return isPropertyAccessExpression(expression) ? rootIdentifier(expression.expression) : undefined;
}

export function resolvedDeclaration(symbol: Symbol, st: State): Declaration | undefined {
  let current = symbol;
  for (let step = 0; step < 32 && current.flags & SymbolFlags.Alias; step += 1) {
    current = st.ctx.checker.getAliasedSymbol(current);
  }
  return current.declarations[0]?.resolve();
}

export function isGlobalName(call: CallExpression | NewExpression, st: State): boolean {
  const root = rootIdentifier(call.expression);
  const symbol = root && st.ctx.checker.getSymbolAtLocation(root);
  const declarations = (symbol?.declarations ?? []).flatMap((handle) => handle.resolve() ?? []);
  return declarations.every(
    (declaration) => !st.ctx.isTracked(declaration.getSourceFile().fileName),
  );
}

export const OPERATORS_WITH_EFFECTS = new Set<SyntaxKind>([
  SyntaxKind.InKeyword,
  SyntaxKind.InstanceOfKeyword,
]);

export const isAssignment = (kind: SyntaxKind): boolean =>
  kind >= SyntaxKind.FirstAssignment && kind <= SyntaxKind.LastAssignment;
