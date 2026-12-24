import { SyntaxKind } from 'typescript/ast';
import type { Expression, FunctionLikeDeclaration, Node, SourceFile } from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isBindingElement,
  isBlock,
  isCallExpression,
  isClassLikeDeclaration,
  isConditionalExpression,
  isConstructorDeclaration,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isParameterDeclaration,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { fileRunTable } from '../../source-file/run-state.js';
import { mayTakeAbsent } from './asks.js';

type Flow = readonly [name: string, value: Expression];

const BUILDS_FROM_ITS_PARTS = /^(vec|mat|array|select)/;

const tables = fileRunTable<ReadonlySet<string>>();

const textOf = (n: Node | undefined): string =>
  (n as { readonly text?: string } | undefined)?.text ?? '';
const memberName = (n: Node | undefined): string => `.${textOf(n)}`;

function holderName(target: Expression): string {
  const e = underAssertions(target);
  if (isIdentifier(e)) return e.text;
  if (isPropertyAccessExpression(e)) return memberName(e.name);
  return isElementAccessExpression(e) ? holderName(e.expression) : '';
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
  body.forEachChild(visit);
  return out;
}

function nameOfFunction(fn: Node): string {
  if (isConstructorDeclaration(fn)) return textOf((fn.parent as { readonly name?: Node }).name);
  if (isArrowFunction(fn) || isFunctionExpression(fn)) {
    let up: Node = fn.parent;
    while (!isVariableDeclaration(up) && !isPropertyDeclaration(up) && !isPropertyAssignment(up)) {
      if (isFunctionLike(up) || up.parent === undefined || isCallExpression(up)) return '';
      up = up.parent;
    }
    return isVariableDeclaration(up) ? textOf(up.name) : memberName(up.name);
  }
  const { name } = fn as { readonly name?: Node };
  return isClassLikeDeclaration(fn.parent) ? memberName(name) : textOf(name);
}

function flowsIn(sourceFile: SourceFile): readonly Flow[] {
  const flows: Flow[] = [];
  const functions = new Map<string, FunctionLikeDeclaration[]>();
  const calls: (readonly [string, readonly Expression[]])[] = [];
  const bind = (name: Node | undefined, value: Expression): void => {
    if (name === undefined) return;
    if (isIdentifier(name)) flows.push([name.text, value]);
    else
      name.forEachChild((n) => {
        if (isBindingElement(n)) bind(n.name, value);
      });
  };
  const visit = (n: Node): void => {
    if (isFunctionLike(n)) {
      const fn = n as FunctionLikeDeclaration;
      const name = nameOfFunction(fn);
      functions.set(name, [...(functions.get(name) ?? []), fn]);
      for (const result of resultsOf(fn)) flows.push([name, result]);
    }
    if (isVariableDeclaration(n)) {
      if (n.initializer !== undefined) bind(n.name, n.initializer);
      if (isForOfStatement(n.parent.parent)) bind(n.name, n.parent.parent.expression);
    }
    if (isBindingElement(n) && n.name !== undefined && isIdentifier(n.name))
      flows.push([n.name.text, (n.propertyName ?? n.name) as Node as Expression]);
    if (isPropertyAssignment(n) || isPropertyDeclaration(n))
      if (n.initializer !== undefined) flows.push([memberName(n.name), n.initializer]);
    if (isShorthandPropertyAssignment(n))
      flows.push([memberName(n.name), n.name as Node as Expression]);
    if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken) {
      const list = underAssertions(n.left);
      const targets = isArrayLiteralExpression(list) ? list.elements : [list];
      for (const target of targets) flows.push([holderName(target), n.right]);
    }
    if (isCallExpression(n) || isNewExpression(n)) {
      const callee = underAssertions(n.expression);
      const given = n.arguments ?? [];
      calls.push([holderName(callee), given]);
      if (isPropertyAccessExpression(callee))
        for (const a of given) {
          flows.push([holderName(callee.expression), a]);
          const fn = underAssertions(a);
          if (isArrowFunction(fn) || isFunctionExpression(fn))
            for (const p of fn.parameters) bind(p.name, callee.expression);
        }
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  for (const [name, given] of calls)
    for (const fn of functions.get(name) ?? [])
      fn.parameters.forEach((p, i) => {
        const value = given[i];
        if (value === undefined || !isParameterDeclaration(p)) return;
        bind(p.name, value);
        if (isConstructorDeclaration(fn)) flows.push([memberName(p.name), value]);
      });
  return flows;
}

function carries(value: Expression, names: ReadonlySet<string>, sourceFile: SourceFile): boolean {
  const inside = (x: Expression): boolean => carries(x, names, sourceFile);
  const e = underAssertions(value);
  if (mayTakeAbsent(e, sourceFile)) return true;
  if (isConditionalExpression(e)) return inside(e.whenTrue) || inside(e.whenFalse);
  if (isBinaryExpression(e))
    return e.operatorToken.kind === SyntaxKind.QuestionQuestionToken && inside(e.right);
  if (isArrayLiteralExpression(e)) return e.elements.some(inside);
  if (isElementAccessExpression(e)) return inside(e.expression);
  if (isIdentifier(e)) return names.has(e.text) || names.has(memberName(e));
  if (isPropertyAccessExpression(e)) return names.has(memberName(e.name)) || inside(e.expression);
  if (!isCallExpression(e)) return false;
  const callee = underAssertions(e.expression);
  if (isIdentifier(callee))
    return (
      names.has(callee.text) ||
      (BUILDS_FROM_ITS_PARTS.test(callee.text) && e.arguments.some(inside))
    );
  return inside(callee);
}

function namesGivenAbsent(sourceFile: SourceFile): ReadonlySet<string> {
  const held = tables.get(sourceFile);
  if (held !== undefined) return held;
  const names = new Set<string>();
  let open = flowsIn(sourceFile).filter(([name]) => name.length > 1 || /^\w|^\$/.test(name));
  for (let before = -1; before !== names.size;) {
    before = names.size;
    open = open.filter(([name, value]) => {
      if (names.has(name)) return false;
      if (!carries(value, names, sourceFile)) return true;
      names.add(name);
      return false;
    });
  }
  tables.set(sourceFile, names);
  return names;
}

export const mayHaveLostItsFlag = (node: Expression, sourceFile: SourceFile): boolean =>
  carries(node, namesGivenAbsent(sourceFile), sourceFile);
