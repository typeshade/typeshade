import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  Expression,
  Identifier,
  Node,
  ParameterDeclaration,
  SourceFile,
  TypeNode,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isNewExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { fileRunTable } from '../source-file/run-state.js';
import { Reader } from '../source-types.js';
import { functionsGivenBy, type Callee } from './callees.js';
import { functionAt } from './functions.js';
import { mayRun } from './members.js';
import { bare } from './places.js';

const VALUES = fileRunTable<readonly Callee[]>();

export function functionsRunBy(value: Expression): readonly Callee[] {
  return holdsAFunction(value) ? withTheOthers(value) : functionsGivenBy(value);
}

export function functionsRunAsACallback(value: Expression): readonly Callee[] {
  return holdsAFunction(value) || namesAMethod(bare(value))
    ? withTheOthers(value)
    : functionsGivenBy(value);
}

function withTheOthers(value: Expression): readonly Callee[] {
  const flow = functionsGivenBy(value);
  const written = parametersOfType(value);
  const alike = (f: Callee): boolean =>
    [...(written === undefined ? [] : [written]), ...flow.map((g) => g.parameters)].some((taken) =>
      sameTypes(taken, f.parameters),
    );
  return [...new Set([...flow, ...functionValues(value.getSourceFile()).filter(alike)])];
}

function holdsAFunction(value: Expression): boolean {
  const e = bare(value);
  if (isPropertyAccessExpression(e)) return !namesAMethod(e);
  if (!isIdentifier(e)) return !isArrowFunction(e) && !isFunctionExpression(e);
  const declared = new Reader(e.getSourceFile()).declOf(e.text, e);
  if (declared === undefined) return false;
  return !(isVariableDeclaration(declared) && isLocalFunction(declared.initializer, declared));
}

const isLocalFunction = (initializer: Expression | undefined, declared: Node): boolean =>
  initializer !== undefined &&
  isWrittenFunction(bare(initializer)) &&
  (declared.parent.flags & NodeFlags.Const) !== 0;

const isWrittenFunction = (e: Expression): boolean => isArrowFunction(e) || isFunctionExpression(e);

const namesAMethod = (e: Expression): boolean =>
  isPropertyAccessExpression(e) &&
  (functionAt(e) !== undefined ||
    mayRun(e.expression, e.name.text, 'method', new Reader(e.getSourceFile())).length > 0);

function parametersOfType(value: Expression): readonly ParameterDeclaration[] | undefined {
  const sourceFile = value.getSourceFile();
  const type = new Reader(sourceFile).typeOf(value);
  if (type === undefined || type.kind === 'named') return undefined;
  let written: TypeNode = type;
  while (isParenthesizedTypeNode(written)) written = written.type;
  written = aliased(written, sourceFile);
  return isFunctionTypeNode(written) ? [...written.parameters] : undefined;
}

function aliased(type: TypeNode, sourceFile: SourceFile): TypeNode {
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return type;
  const { text } = type.typeName;
  const alias = sourceFile.statements.find(
    (st) => isTypeAliasDeclaration(st) && st.name.text === text,
  );
  return alias !== undefined && isTypeAliasDeclaration(alias) ? alias.type : type;
}

function sameTypes(
  taken: readonly ParameterDeclaration[],
  given: readonly ParameterDeclaration[],
): boolean {
  const text = (q: ParameterDeclaration | undefined): string | undefined =>
    q?.type === undefined
      ? undefined
      : aliased(q.type, q.getSourceFile()).getText().replace(/\s+/g, '');
  return taken.every((q, i) => {
    const [a, b] = [text(q), text(given[i])];
    return a === undefined || b === undefined || a === b;
  });
}

function functionValues(sourceFile: SourceFile): readonly Callee[] {
  const known = VALUES.get(sourceFile);
  if (known !== undefined) return known;
  const found = new Set<Callee>();
  const visit = (n: Node): void => {
    if (isPropertyAccessExpression(n) ? isValue(n) && namesAMethod(n) : isStored(n))
      for (const f of functionsNamedBy(n as Expression)) found.add(f);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  const values = [...found];
  VALUES.set(sourceFile, values);
  return values;
}

const functionsNamedBy = (e: Expression): readonly Callee[] => {
  const file = isIdentifier(e) ? functionAt(e) : undefined;
  return isIdentifier(e) ? (file === undefined ? [] : [file]) : functionsGivenBy(e);
};

function isValue(e: Node): boolean {
  let at = e;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  return !(isCallExpression(at.parent) && at.parent.expression === at);
}

function isStored(e: Node): e is Identifier | Expression {
  if (!isIdentifier(e) && !isArrowFunction(e) && !isFunctionExpression(e)) return false;
  let at: Node = e;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const to = at.parent;
  if (isCallExpression(to) || isNewExpression(to)) return false;
  if (isVariableDeclaration(to))
    return to.initializer === at && (isIdentifier(e) || !isLocalFunction(e, to));
  return (
    (isPropertyDeclaration(to) || isPropertyAssignment(to) || isParameterDeclaration(to)
      ? to.initializer === at
      : isArrayLiteralExpression(to) || isReturnStatement(to)) ||
    (isConditionalExpression(to) && to.condition !== at) ||
    (isBinaryExpression(to) &&
      to.operatorToken.kind === SyntaxKind.EqualsToken &&
      to.right === at) ||
    (isArrowFunction(to) && to.body === at)
  );
}
