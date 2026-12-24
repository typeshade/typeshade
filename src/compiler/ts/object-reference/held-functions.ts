import { NodeFlags, SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  Expression,
  Identifier,
  Node,
  PropertyAccessExpression,
  SourceFile,
  TypeNode,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isConditionalExpression,
  isFunctionExpression,
  isFunctionTypeNode,
  isIdentifier,
  isNewExpression,
  isNonNullExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isParenthesizedTypeNode,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isSatisfiesExpression,
  isShorthandPropertyAssignment,
  isTypeAliasDeclaration,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { fileRunTable, nodeRunTable } from '../source-file/run-state.js';
import { Reader } from '../source-types.js';
import { HELD, functionsGivenBy, type Callee } from './callees.js';
import { fileFunctionNamed } from '../file-function.js';
import { mayReach, mayRun } from './members.js';
import { CHOICES } from './origins.js';
import { ARRAY_MUTATORS, bare } from './places.js';

type Signature = Pick<Callee, 'parameters' | 'type'>;

const VALUES = fileRunTable<readonly Expression[]>();
const TEXTS = nodeRunTable<TypeNode, string>();

export function functionsRunBy(value: Expression): readonly Callee[] {
  return holdsAFunction(value) ? withTheOthers(value) : functionsGivenBy(value);
}

export function functionsRunAsACallback(value: Expression): readonly Callee[] {
  return holdsAFunction(value) || namesAMethod(bare(value))
    ? withTheOthers(value)
    : functionsGivenBy(value);
}

function readTheOthers(value: Expression): readonly Callee[] {
  const flow = functionsGivenBy(value);
  const written = writtenTypeOf(value);
  const alike = (f: Callee): boolean =>
    [...(written === undefined ? [] : [written]), ...flow].some((taken) => sameTypes(taken, f));
  return [...new Set([...flow, ...functionValues(value.getSourceFile()).filter(alike)])];
}

type FunctionsOf = (value: Expression) => readonly Callee[];
let others: FunctionsOf | undefined;

function withTheOthers(value: Expression): readonly Callee[] {
  others ??= HELD.once(readTheOthers);
  return others(value);
}

function holdsAFunction(value: Expression): boolean {
  const e = bare(value);
  if (isPropertyAccessExpression(e)) return !namesAMethod(e) || !isSurelyAMethod(e);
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

const isSurelyAMethod = (e: PropertyAccessExpression): boolean =>
  fileFunctionNamed(e) !== undefined ||
  mayReach(e.expression, e.name.text, 'method', new Reader(e.getSourceFile())).isCertain;

const namesAMethod = (e: Expression): boolean =>
  isPropertyAccessExpression(e) &&
  (fileFunctionNamed(e) !== undefined ||
    mayRun(e.expression, e.name.text, 'method', new Reader(e.getSourceFile())).length > 0);

function writtenTypeOf(value: Expression): Signature | undefined {
  const sourceFile = value.getSourceFile();
  const type = new Reader(sourceFile).typeOf(value);
  if (type === undefined || type.kind === 'named') return undefined;
  let written: TypeNode = type;
  while (isParenthesizedTypeNode(written)) written = written.type;
  written = aliased(written, sourceFile);
  return isFunctionTypeNode(written) ? written : undefined;
}

function aliased(type: TypeNode, sourceFile: SourceFile): TypeNode {
  if (!isTypeReferenceNode(type) || !isIdentifier(type.typeName)) return type;
  const { text } = type.typeName;
  const alias = sourceFile.statements.find(
    (st) => isTypeAliasDeclaration(st) && st.name.text === text,
  );
  return alias !== undefined && isTypeAliasDeclaration(alias) ? alias.type : type;
}

function sameTypes(taken: Signature, given: Signature): boolean {
  const same = (a: TypeNode | undefined, b: TypeNode | undefined): boolean =>
    a === undefined || b === undefined || typeText(a) === typeText(b);
  return (
    same(taken.type, given.type) &&
    taken.parameters.every((q, i) => same(q.type, given.parameters[i]?.type))
  );
}

function typeText(type: TypeNode): string {
  let text = TEXTS.get(type);
  if (text === undefined) {
    text = aliased(type, type.getSourceFile()).getText().replace(/\s+/g, '');
    TEXTS.set(type, text);
  }
  return text;
}

const functionValues = (sourceFile: SourceFile): readonly Callee[] =>
  HELD.of(sourceFile, sourceFile, () => valuesIn(sourceFile).flatMap(functionsNamedBy));

function valuesIn(sourceFile: SourceFile): readonly Expression[] {
  const known = VALUES.get(sourceFile);
  if (known !== undefined) return known;
  const values: Expression[] = [];
  const visit = (n: Node): void => {
    if (isPropertyAccessExpression(n) ? isValue(n) && namesAMethod(n) : isStored(n))
      values.push(n as Expression);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  VALUES.set(sourceFile, values);
  return values;
}

const functionsNamedBy = (e: Expression): readonly Callee[] => {
  const file = isIdentifier(e) ? fileFunctionNamed(e) : undefined;
  if (!isIdentifier(e)) return functionsGivenBy(e);
  return file === undefined ? localFunctionNamed(e) : [file];
};

function localFunctionNamed(e: Identifier): readonly Callee[] {
  const declared = new Reader(e.getSourceFile()).declOf(e.text, e);
  return declared !== undefined &&
    isVariableDeclaration(declared) &&
    isLocalFunction(declared.initializer, declared)
    ? functionsGivenBy(declared.initializer!)
    : [];
}

const putsInAnArray = (call: Node): boolean => {
  if (!isCallExpression(call)) return false;
  const callee = bare(call.expression);
  return isPropertyAccessExpression(callee)
    ? ARRAY_MUTATORS.has(callee.name.text)
    : isIdentifier(callee) && callee.text === 'array';
};

function isValue(e: Node): boolean {
  let at = e;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  return !(isCallExpression(at.parent) && at.parent.expression === at);
}

const givesItsOperand = (n: Node): boolean =>
  isParenthesizedExpression(n) ||
  isAsExpression(n) ||
  isSatisfiesExpression(n) ||
  isNonNullExpression(n) ||
  (isBinaryExpression(n) &&
    (CHOICES.has(n.operatorToken.kind) || n.operatorToken.kind === SyntaxKind.CommaToken));

function isStored(e: Node): e is Identifier | Expression {
  if (!isIdentifier(e) && !isArrowFunction(e) && !isFunctionExpression(e)) return false;
  let at: Node = e;
  while (givesItsOperand(at.parent)) at = at.parent;
  const to = at.parent;
  if (isCallExpression(to) || isNewExpression(to))
    return putsInAnArray(to) && (to as CallExpression).expression !== at;
  if (isShorthandPropertyAssignment(to)) return to.name === at;
  if (isVariableDeclaration(to))
    return to.initializer === at && (isIdentifier(e) || !isLocalFunction(e, to));
  return (
    (isPropertyDeclaration(to) || isPropertyAssignment(to) || isParameterDeclaration(to)
      ? to.initializer === at
      : isArrayLiteralExpression(to) || isReturnStatement(to)) ||
    (isConditionalExpression(to) && to.condition !== at) ||
    (isBinaryExpression(to) &&
      to.operatorToken.kind >= SyntaxKind.FirstAssignment &&
      to.operatorToken.kind <= SyntaxKind.LastAssignment &&
      to.right === at) ||
    (isArrowFunction(to) && to.body === at)
  );
}
