// Implements: Rule 8.8, Rule 8.18, Rule 8.25 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  BindingElement,
  CallExpression,
  ConstructorDeclaration,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  MethodDeclaration,
  NewExpression,
  Node,
  ParameterDeclaration,
  PropertyAccessExpression,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  findAncestor,
  isArrayLiteralExpression,
  isArrowFunction,
  isBinaryExpression,
  isBlock,
  isCallExpression,
  isCaseClause,
  isConditionalExpression,
  isConstructorDeclaration,
  isDefaultClause,
  isElementAccessExpression,
  isForOfStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isNewExpression,
  isObjectBindingPattern,
  isParameterDeclaration,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { Reader, eachOwn } from '../source-types.js';
import { fileFunctionNamed } from '../file-function.js';
import { functionsRunBy } from './held-functions.js';
import { constructorsOf, mayReach } from './members.js';
import { CALLBACK_METHODS } from './callback-methods.js';
import { heldValues } from './held-values.js';
import { bare } from './places.js';
import { fileRunTable } from '../source-file/run-state.js';
import { isCodeSignature } from '../syntax/code-signature.js';

export type Callee = FunctionDeclaration | MethodDeclaration | ConstructorDeclaration | WrittenHere;
export type Call = CallExpression | NewExpression;
type WrittenHere = ArrowFunction | FunctionExpression;

export const HELD = heldValues<Callee>();
const OF_ELEMENTS = new Map([...CALLBACK_METHODS.keys()].map((m) => [m, m === 'reduce' ? 1 : 0]));
const FIELDS = fileRunTable<ReadonlyMap<string, readonly Expression[]>>();
const CALLS = fileRunTable<readonly Call[]>();

export const calleesOf = HELD.once((call: Call): readonly Callee[] => {
  const callee = bare(call.expression);
  if (isNewExpression(call) || callee.kind === SyntaxKind.SuperKeyword)
    return constructorsOf(callee);
  return functionsRunBy(callee);
});

function membersCalled(callee: PropertyAccessExpression): readonly Callee[] {
  const file = fileFunctionNamed(callee);
  if (file !== undefined) return [file];
  const reader = new Reader(callee.getSourceFile());
  const reached = mayReach(callee.expression, callee.name.text, 'method', reader);
  const methods = reached.running.filter(isMethodDeclaration);
  const inFields = reached.fields.flatMap((f) => (f.initializer ? [f.initializer] : []));
  return methods.length + inFields.length > 0 && reached.isCertain
    ? [...methods, ...inFields.flatMap(functionsGivenBy)]
    : [...methods, ...heldInField(callee.name.text, callee.getSourceFile())];
}

export function functionsGivenBy(value: Expression): readonly Callee[] {
  const e = bare(value);
  if (isArrowFunction(e) || isFunctionExpression(e)) return [e];
  if (isPropertyAccessExpression(e)) return membersCalled(e);
  if (isArrayLiteralExpression(e)) return e.elements.flatMap(functionsGivenBy);
  if (isElementAccessExpression(e)) return functionsGivenBy(e.expression);
  if (isCallExpression(e)) return calleesOf(e).flatMap(functionsReturnedBy);
  if (isConditionalExpression(e))
    return [...functionsGivenBy(e.whenTrue), ...functionsGivenBy(e.whenFalse)];
  if (!isIdentifier(e)) return [];
  const nested = nestedFunction(e);
  if (nested !== undefined) return [nested];
  const declared = new Reader(e.getSourceFile()).declOf(e.text, e);
  if (declared === undefined) {
    const file = fileFunctionNamed(e);
    return file === undefined ? [] : [file];
  }
  if (isParameterDeclaration(declared)) return handedTo(declared);
  return isVariableDeclaration(declared) ? assignedTo(declared) : takenFrom(declared);
}

function takenFrom(element: BindingElement): readonly Callee[] {
  const key = element.propertyName ?? element.name;
  if (isObjectBindingPattern(element.parent))
    return key !== undefined && isIdentifier(key)
      ? heldInField(key.text, element.getSourceFile())
      : [];
  const variable = findAncestor(element, isVariableDeclaration);
  return variable?.initializer === undefined ? [] : functionsGivenBy(variable.initializer);
}

function nestedFunction(name: Identifier): FunctionDeclaration | undefined {
  const reader = new Reader(name.getSourceFile());
  const variable = reader.declOf(name.text, name);
  for (let at: Node = name.parent; !isSourceFile(at); at = at.parent) {
    if (isBlock(at) || isCaseClause(at) || isDefaultClause(at)) {
      const found = at.statements.find(
        (st): st is FunctionDeclaration =>
          isFunctionDeclaration(st) && st.name?.text === name.text && st.body !== undefined,
      );
      if (found !== undefined) return found;
    }
    if (variable !== undefined && findAncestor(variable, (n) => n === at) !== undefined)
      return undefined;
  }
  return undefined;
}

function functionsReturnedBy(callee: Callee): readonly Callee[] {
  const { body } = callee;
  if (body === undefined) return [];
  return HELD.of(callee.getSourceFile(), callee, () => {
    if (!isBlock(body)) return functionsGivenBy(body as Expression);
    const given: Callee[] = [];
    eachOwn(body, (n) => {
      if (isReturnStatement(n) && n.expression !== undefined)
        given.push(...functionsGivenBy(n.expression));
    });
    return given;
  });
}

const assignedTo = (variable: VariableDeclaration): readonly Callee[] =>
  HELD.of(variable.getSourceFile(), variable, () => {
    const reader = new Reader(variable.getSourceFile());
    const values = variable.initializer === undefined ? [] : [variable.initializer];
    const loop = variable.parent.parent;
    if (isForOfStatement(loop) && loop.initializer === variable.parent)
      values.push(loop.expression);
    const find = (n: Node): void => {
      if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken) {
        let to = bare(n.left);
        while (isElementAccessExpression(to)) to = bare(to.expression);
        if (isIdentifier(to) && reader.declOf(to.text, to) === variable) values.push(n.right);
      }
      n.forEachChild(find);
    };
    const scope = findAncestor(variable, isBlock);
    if (scope !== undefined) find(scope);
    return values.flatMap(functionsGivenBy);
  });

function handedTo(parameter: ParameterDeclaration): readonly Callee[] {
  const taker = parameter.parent;
  if (!isCodeSignature(taker)) return [];
  const at = taker.parameters.findIndex((q) => q === parameter);
  return HELD.of(parameter.getSourceFile(), parameter, () =>
    callsIn(parameter.getSourceFile()).flatMap((call) => {
      if (iterates(call, taker, at)) return functionsGivenBy(call.expression.expression);
      const value = call.arguments?.[at];
      return value !== undefined && calleesOf(call).some((c) => c === taker)
        ? functionsGivenBy(value)
        : [];
    }),
  );
}

function iterates(
  call: Call,
  callback: Node,
  at: number,
): call is CallExpression & { readonly expression: PropertyAccessExpression } {
  return (
    isCallExpression(call) &&
    isPropertyAccessExpression(call.expression) &&
    OF_ELEMENTS.get(call.expression.name.text) === at &&
    call.arguments[0] !== undefined &&
    functionsGivenBy(call.arguments[0]).some((f) => f === callback)
  );
}

function heldInField(name: string, sourceFile: SourceFile): readonly Callee[] {
  const fields = FIELDS.get(sourceFile) ?? fieldValues(sourceFile);
  FIELDS.set(sourceFile, fields);
  const values = fields.get(name);
  if (values === undefined) return [];
  return HELD.of(sourceFile, name, () => values.flatMap(functionsGivenBy));
}

function fieldValues(sourceFile: SourceFile): ReadonlyMap<string, readonly Expression[]> {
  const values = new Map<string, Expression[]>();
  const add = (name: Node, value: Node | undefined): void => {
    if (!(isIdentifier(name) || isPrivateIdentifier(name)) || value === undefined) return;
    values.set(name.text, [...(values.get(name.text) ?? []), value as Expression]);
  };
  const visit = (n: Node): void => {
    if (isPropertyDeclaration(n) || isPropertyAssignment(n)) add(n.name, n.initializer);
    else if (isShorthandPropertyAssignment(n)) add(n.name, n.name);
    else if (isParameterDeclaration(n) && isConstructorDeclaration(n.parent)) add(n.name, n.name);
    else if (isVariableDeclaration(n) && isModuleBlock(n.parent.parent.parent))
      add(n.name, n.initializer);
    else if (isBinaryExpression(n) && n.operatorToken.kind === SyntaxKind.EqualsToken) {
      const to = bare(n.left);
      if (isPropertyAccessExpression(to)) add(to.name, n.right);
    }
    n.forEachChild(visit);
  };
  visit(sourceFile);
  return values;
}

function callsIn(sourceFile: SourceFile): readonly Call[] {
  const known = CALLS.get(sourceFile);
  if (known !== undefined) return known;
  const calls: Call[] = [];
  const visit = (n: Node): void => {
    if (isCallExpression(n) || isNewExpression(n)) calls.push(n);
    n.forEachChild(visit);
  };
  visit(sourceFile);
  CALLS.set(sourceFile, calls);
  return calls;
}
