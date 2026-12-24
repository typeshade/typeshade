import { SyntaxKind } from 'typescript/ast';
import type { Expression, FunctionLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBlock,
  isCallExpression,
  isConditionalExpression,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isPropertyAccessExpression,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { fileRunTable } from '../../source-file/run-state.js';
import { mayTakeAbsent } from './asks.js';

interface Named {
  readonly values: ReadonlyMap<string, readonly Expression[]>;
  readonly functions: ReadonlyMap<string, readonly FunctionLikeDeclaration[]>;
}

const tables = fileRunTable<Named>();

function push<T>(into: Map<string, T[]>, name: Node, value: T): void {
  const at = (name as { readonly text?: string }).text;
  if (at === undefined) return;
  const held = into.get(at);
  if (held === undefined) into.set(at, [value]);
  else held.push(value);
}

function namedIn(sourceFile: SourceFile): Named {
  let named = tables.get(sourceFile);
  if (named !== undefined) return named;
  const values = new Map<string, Expression[]>();
  const functions = new Map<string, FunctionLikeDeclaration[]>();
  const bind = (name: Node, value: Expression): void => {
    if (isIdentifier(name)) push(values, name, value);
    else
      name.forEachChild((n) => {
        if (isBindingElement(n) && n.name !== undefined) bind(n.name, value);
      });
  };
  const visit = (n: Node): void => {
    if (isFunctionDeclaration(n) && n.name !== undefined) push(functions, n.name, n);
    if (isVariableDeclaration(n) && n.initializer !== undefined) {
      const init = underAssertions(n.initializer);
      if (isArrowFunction(init) || isFunctionExpression(init)) push(functions, n.name, init);
      else bind(n.name, init);
    }
    if (isVariableDeclaration(n) && isForOfStatement(n.parent.parent))
      bind(n.name, n.parent.parent.expression);
    if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken) {
      const target = underAssertions(n.left);
      if (isIdentifier(target)) push(values, target, n.right);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  tables.set(sourceFile, (named = { values, functions }));
  return named;
}

function resultsOf(fn: FunctionLikeDeclaration): readonly Expression[] {
  const { body } = fn;
  if (body === undefined) return [];
  if (!isBlock(body)) return [body as Expression];
  const out: Expression[] = [];
  const visit = (n: Node): void => {
    if (isFunctionLike(n)) return;
    if (isReturnStatement(n) && n.expression !== undefined) out.push(n.expression);
    n.forEachChild(visit);
  };
  visit(body);
  return out;
}

export function mayHaveLostItsFlag(node: Expression, sourceFile: SourceFile): boolean {
  const named = namedIn(sourceFile);
  const seen = new Set<unknown>();
  const carries = (value: Expression): boolean => {
    const e = underAssertions(value);
    if (mayTakeAbsent(e, sourceFile)) return true;
    if (isConditionalExpression(e)) return carries(e.whenTrue) || carries(e.whenFalse);
    if (isBinaryExpression(e))
      return e.operatorToken.kind === SyntaxKind.QuestionQuestionToken && carries(e.right);
    if (isArrayLiteralExpression(e)) return e.elements.some((x) => carries(x));
    if (isElementAccessExpression(e)) return carries(e.expression);
    if (isIdentifier(e)) {
      if (seen.has(e.text)) return false;
      seen.add(e.text);
      return (named.values.get(e.text) ?? []).some(carries);
    }
    if (!isCallExpression(e)) return false;
    const callee = underAssertions(e.expression);
    if (isPropertyAccessExpression(callee)) return false;
    if (!isIdentifier(callee)) return false;
    return (named.functions.get(callee.text) ?? []).some((fn) => {
      if (fn.typeParameters !== undefined && e.arguments.some((a) => carries(a))) return true;
      if (fn.type !== undefined || seen.has(fn)) return false;
      seen.add(fn);
      return resultsOf(fn).some(carries);
    });
  };
  return carries(node);
}
