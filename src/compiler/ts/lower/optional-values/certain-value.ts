import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isClassLikeDeclaration,
  isConstructorDeclaration,
  isInterfaceDeclaration,
  isObjectLiteralExpression,
  isParameterDeclaration,
  isConditionalExpression,
  isEnumDeclaration,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isIdentifier,
  isImportDeclaration,
  isNumericLiteral,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isShorthandPropertyAssignment,
  isReturnStatement,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { underAssertions } from '../../narrowing/absent-sources.js';
import { fileRunTable } from '../../source-file/run-state.js';

interface Names {
  readonly values: ReadonlyMap<string, readonly Expression[]>;
  readonly results: ReadonlyMap<string, readonly Expression[]>;
  readonly others: ReadonlySet<string>;
  readonly enums: ReadonlySet<string>;
  readonly members: ReadonlyMap<string, readonly Expression[]>;
  readonly spread: ReadonlySet<string>;
}

const HANDS_ON_AN_OPERAND: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.QuestionQuestionToken,
  SyntaxKind.BarBarToken,
  SyntaxKind.AmpersandAmpersandToken,
  SyntaxKind.CommaToken,
]);

const STORES_A_VALUE: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.EqualsToken,
  SyntaxKind.QuestionQuestionEqualsToken,
  SyntaxKind.BarBarEqualsToken,
  SyntaxKind.AmpersandAmpersandEqualsToken,
]);

const isMember = (n: Node): boolean =>
  isClassLikeDeclaration(n.parent) ||
  isInterfaceDeclaration(n.parent) ||
  isObjectLiteralExpression(n.parent);

const textOf = (n: Node): string => (n as { readonly text?: string }).text ?? '';

const KEEPS_ITS_ARGUMENTS = /^(vec|mat|array|select)/;

const tables = fileRunTable<Names>();

function resultsOf(body: Node): readonly Expression[] {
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

function namesOf(sourceFile: SourceFile): Names {
  let names = tables.get(sourceFile);
  if (names !== undefined) return names;
  const values = new Map<string, Expression[]>();
  const results = new Map<string, Expression[]>();
  const others = new Set<string>();
  const enums = new Set<string>();
  const members = new Map<string, Expression[]>();
  const spread = new Set<string>();
  const add = (into: Map<string, Expression[]>, name: string, more: readonly Expression[]): void =>
    void into.set(name, [...(into.get(name) ?? []), ...more]);
  const declared = new Set<Node>();
  const visit = (n: Node): void => {
    if (isFunctionDeclaration(n) && n.name !== undefined && n.body !== undefined) {
      declared.add(n.name);
      add(results, n.name.text, resultsOf(n.body));
    }
    if (isVariableDeclaration(n) && isIdentifier(n.name) && !isForOfStatement(n.parent.parent)) {
      declared.add(n.name);
      const init = n.initializer && underAssertions(n.initializer);
      if (init !== undefined && (isArrowFunction(init) || isFunctionExpression(init)))
        add(results, n.name.text, resultsOf(init.body));
      else add(values, n.name.text, init === undefined ? [] : [init]);
    }
    if (isBinaryExpression(n) && STORES_A_VALUE.has(n.operatorToken.kind)) {
      const target = underAssertions(n.left);
      if (isIdentifier(target)) add(values, target.text, [n.right]);
      else if (isPropertyAccessExpression(target)) add(members, target.name.text, [n.right]);
      else target.forEachChild(everyName);
    }
    if ((isPropertyAssignment(n) || isPropertyDeclaration(n)) && n.initializer !== undefined)
      add(members, textOf(n.name), [n.initializer]);
    if (isShorthandPropertyAssignment(n)) spread.add(textOf(n.name));
    if (isEnumDeclaration(n)) {
      enums.add(n.name.text);
      declared.add(n.name);
    }
    const { name } = n as { readonly name?: Node };
    if (name !== undefined && isIdentifier(name) && !declared.has(name))
      if (!isPropertyAccessExpression(n) && !isMember(n)) others.add(name.text);
    if (isParameterDeclaration(n) && isConstructorDeclaration(n.parent)) spread.add(textOf(n.name));
    n.forEachChild(visit);
  };
  const everyName = (n: Node): void => {
    if (isIdentifier(n)) {
      others.add(n.text);
      spread.add(n.text);
    }
    n.forEachChild(everyName);
  };
  visit(sourceFile);
  tables.set(sourceFile, (names = { values, results, others, enums, members, spread }));
  return names;
}

export function everyValueOf(
  place: Expression,
  sourceFile: SourceFile,
): readonly Expression[] | undefined {
  const { values, results, others, members, spread } = namesOf(sourceFile);
  if (isPropertyAccessExpression(place))
    return spread.has(place.name.text) || sourceFile.statements.some((s) => isImportDeclaration(s))
      ? undefined
      : (members.get(place.name.text) ?? []);
  const name = textOf(place);
  return others.has(name) || results.has(name) ? undefined : values.get(name);
}

export function isCertainlyThere(node: Expression, sourceFile: SourceFile): boolean {
  const { values, results, others, enums } = namesOf(sourceFile);
  const assumed = new Set<string>();
  const allOf = (
    name: string,
    held: ReadonlyMap<string, readonly Expression[]>,
    other: ReadonlyMap<string, readonly Expression[]>,
  ): boolean => {
    if (assumed.has(name)) return true;
    const given = held.get(name);
    if (given === undefined || given.length === 0 || other.has(name) || others.has(name))
      return false;
    assumed.add(name);
    return given.every(isCertain);
  };
  const isCertain = (value: Expression): boolean => {
    const e = underAssertions(value);
    if (isNumericLiteral(e) || isPrefixUnaryExpression(e)) return true;
    if (e.kind === SyntaxKind.TrueKeyword || e.kind === SyntaxKind.FalseKeyword) return true;
    if (isConditionalExpression(e)) return isCertain(e.whenTrue) && isCertain(e.whenFalse);
    if (isBinaryExpression(e))
      return !HANDS_ON_AN_OPERAND.has(e.operatorToken.kind)
        ? e.operatorToken.kind < SyntaxKind.FirstAssignment ||
            e.operatorToken.kind > SyntaxKind.LastAssignment
        : isCertain(e.left) && isCertain(e.right);
    if (isIdentifier(e)) return allOf(e.text, values, results);
    if (isPropertyAccessExpression(e)) {
      const object = underAssertions(e.expression);
      return isIdentifier(object) && enums.has(object.text) && isUndeclared(object.text);
    }
    if (!isCallExpression(e)) return false;
    const callee = underAssertions(e.expression);
    if (isPropertyAccessExpression(callee)) {
      const object = underAssertions(callee.expression);
      return isIdentifier(object) && object.text === 'Math' && isUndeclared('Math');
    }
    if (!isIdentifier(callee)) return false;
    if (isUndeclared(callee.text))
      return !KEEPS_ITS_ARGUMENTS.test(callee.text) || e.arguments.every(isCertain);
    return allOf(callee.text, results, values);
  };
  const isUndeclared = (name: string): boolean =>
    !values.has(name) && !results.has(name) && !others.has(name);
  return isCertain(node);
}
