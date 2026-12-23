import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type { Expression, Node, Statement } from 'typescript/ast';
import {
  isBinaryExpression,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isNumericLiteral,
  isPropertyAccessExpression,
  isSourceFile,
  isVariableStatement,
} from 'typescript/ast/is';
import { unparenthesized } from './form.js';

const LARGEST = 0x7fffffff;

type Statements = readonly Statement[];

function constantIn(statements: Statements, name: string): Expression | undefined {
  for (const statement of statements) {
    if (!isVariableStatement(statement)) continue;
    if ((statement.declarationList.flags & NodeFlags.Const) === 0) continue;
    for (const d of statement.declarationList.declarations) {
      if (isIdentifier(d.name) && d.name.text === name) return d.initializer;
    }
  }
  return undefined;
}

function namespacesIn(scopes: readonly Statements[], name: string): Statements[] {
  return scopes.flatMap((statements) =>
    statements.flatMap((s) =>
      isModuleDeclaration(s) && s.name.text === name && s.body && isModuleBlock(s.body)
        ? [[...s.body.statements]]
        : [],
    ),
  );
}

function enclosingScopes(node: Node): Statements[] {
  const scopes: Statements[] = [];
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (isModuleBlock(at) || isSourceFile(at)) scopes.push([...at.statements]);
  }
  return scopes;
}

function namespaceNamed(e: Expression): Statements[] {
  if (isIdentifier(e)) {
    for (const scope of enclosingScopes(e)) {
      const found = namespacesIn([scope], e.text);
      if (found.length > 0) return found;
    }
    return [];
  }
  return isPropertyAccessExpression(e)
    ? namespacesIn(namespaceNamed(e.expression), e.name.text)
    : [];
}

function constantNamed(e: Expression): Expression | undefined {
  const [name, scopes] = isIdentifier(e)
    ? [e.text, enclosingScopes(e)]
    : isPropertyAccessExpression(e)
      ? [e.name.text, namespaceNamed(e.expression)]
      : ['', []];
  for (const scope of scopes) {
    const found = constantIn(scope, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function applied(operator: SyntaxKind, a: number, b: number): number | undefined {
  switch (operator) {
    case SyntaxKind.PlusToken:
      return a + b;
    case SyntaxKind.MinusToken:
      return a - b;
    case SyntaxKind.AsteriskToken:
      return a * b;
    case SyntaxKind.SlashToken:
      return a / b;
    case SyntaxKind.PercentToken:
      return a % b;
    default:
      return undefined;
  }
}

function valueOf(e: Expression, reading: ReadonlySet<Expression>): number | undefined {
  const x = unparenthesized(e);
  let value: number | undefined;
  if (isNumericLiteral(x)) value = Number(x.text);
  else if (isBinaryExpression(x)) {
    const a = valueOf(x.left, reading);
    const b = a === undefined ? undefined : valueOf(x.right, reading);
    value = b === undefined ? undefined : applied(x.operatorToken.kind, a!, b);
  } else {
    const init = constantNamed(x);
    if (init !== undefined && !reading.has(init))
      value = valueOf(init, new Set([...reading, init]));
  }
  return value !== undefined && Number.isInteger(value) && value >= 0 && value <= LARGEST
    ? value
    : undefined;
}

export function writtenLength(length: Expression): number | undefined {
  return valueOf(length, new Set());
}
