// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import { SyntaxKind } from 'typescript/ast';
import type {
  ArrowFunction,
  BinaryExpression,
  BindingElement,
  CallExpression,
  ClassElement,
  ConditionalExpression,
  ElementAccessExpression,
  Expression,
  ForOfStatement,
  ForStatement,
  Identifier,
  NewExpression,
  Node,
  NodeArray,
  ParameterDeclaration,
  PostfixUnaryExpression,
  PrefixUnaryExpression,
  PropertyAccessExpression,
  PropertyAssignment,
  PropertyDeclaration,
  ShorthandPropertyAssignment,
  SignatureDeclaration,
  TypeElement,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrayLiteralExpression,
  isArrowFunction,
  isBindingElement,
  isCallExpression,
  isFunctionDeclaration,
  isFunctionExpression,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isPropertySignatureDeclaration,
  isSpreadAssignment,
  isStringLiteral,
  isTypeAliasDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { isCodeSignature } from '../syntax/code-signature.js';
import { memberTyped, readingsFrom } from '../abstract-const.js';
import { calleeAt } from '../abstract-const/callee-at.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { identifiersNamed } from '../abstract-const/syntax-lookup.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import { parameterSources } from '../abstract-const/parameter-sources.js';
import { writtenResultText, writtenTypeText } from '../abstract-const/written-syntax.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { identifierNameOf } from '../syntax/declared-name.js';
import { calleeOf } from './written-callee.js';
import { declaredNamed } from './written-members.js';
import { congruentValue } from './structural-congruence.js';

import {
  AGREE,
  CARRY,
  DISCARD,
  agreesAt,
  binary,
  computed,
  followed,
  isGenericTyped,
  isTypeParameter,
  refuse,
  skip,
  storedInto,
  untyped,
  isAggregate,
  type Verdict,
} from './two-reading-operator.js';
import { callsConstructor } from '../abstract-const/constructor-callee.js';

export type { Verdict } from './two-reading-operator.js';

const K = SyntaxKind;

function resultOf(f: SignatureDeclaration, at: Node, value: Node): Verdict {
  if (isGenericTyped(value)) return CARRY;
  const result = writtenResultText(f, f.getSourceFile());
  if (result !== undefined) return isTypeParameter(value, result) ? CARRY : refuse(at);
  if (isMethodDeclaration(f) || isGetAccessorDeclaration(f)) return CARRY;
  if (isFunctionDeclaration(f)) return CARRY;
  if (!isArrowFunction(f) && !isFunctionExpression(f)) return refuse(at);
  const holder = f.parent;
  if (isVariableDeclaration(holder) && isIdentifier(holder.name)) return CARRY;
  if (isCallExpression(holder) && isPropertyAccessExpression(holder.expression)) {
    const name = holder.expression.name.text;
    if (name === 'reduce' || name === 'map') return CARRY;
    if (name === 'forEach') return DISCARD;
  }
  return refuse(at);
}

function functionAround(node: Node): SignatureDeclaration | undefined {
  for (let n: Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (isCodeSignature(n)) return n as SignatureDeclaration;
  }
  return undefined;
}

const builtin = (callee: Identifier): boolean =>
  calleeAt(callee.text, callee) === undefined &&
  walkDeclarationOf(callee.text, callee) === undefined;

function followedParameter(p: ParameterDeclaration): boolean {
  const sourceFile = p.getSourceFile();
  const sources = parameterSources(p, sourceFile);
  if (Array.isArray(sources)) return true;
  if (sources !== 'escapes' || !isIdentifier(p.name)) return false;
  return identifiersNamed(sourceFile, p.name.text).some(
    (id) => id !== p.name && declarationOf(id.text, id) === p && followed(id),
  );
}

function laterArrow(callee: Expression): SignatureDeclaration | undefined {
  if (!isIdentifier(callee)) return undefined;
  const d = walkDeclarationOf(callee.text, callee);
  if (d === undefined || !isVariableDeclaration(d) || d.initializer === undefined) {
    return undefined;
  }
  const f = skip(d.initializer);
  return isArrowFunction(f) || isFunctionExpression(f) ? f : undefined;
}

function argument(node: CallExpression | NewExpression, value: Node): Verdict {
  const callee = node.expression;
  if (value === callee) return CARRY;
  const i = node.arguments?.indexOf(value as Expression) ?? -1;
  if (isIdentifier(callee) && builtin(callee)) {
    if (isCallExpression(node) && callsConstructor(node, /^(u32|i32)$/)) {
      return congruentValue(value as Expression) ? AGREE : refuse(node);
    }
    if (
      i >= 0 &&
      !(callee.text === 'select' && i === 2) &&
      readingsFrom(node).some((x) => x.tree)
    ) {
      return CARRY;
    }
    if (callsConstructor(node, /^array$/) && node.typeArguments === undefined)
      return verdictOf(node);
    return refuse(node);
  }
  if (isPropertyAccessExpression(callee)) {
    const receiver = loweredTypeOf(node.getSourceFile(), callee.expression);
    if (receiver?.kind === 'array') {
      const name = callee.name.text;
      if (name === 'reduce' && i === 1) return CARRY;
      const searched = name === 'includes' || name === 'indexOf' || name === 'lastIndexOf';
      const element = receiver.elem.kind === 'scalar' ? receiver.elem.scalar : undefined;
      if (searched && element !== undefined && agreesAt(value as Expression, element)) {
        return AGREE;
      }
    }
  }
  const target = calleeOf(node) ?? laterArrow(callee);
  const parameters = target?.parameters.filter(
    (p) => !(isIdentifier(p.name) && p.name.text === 'this'),
  );
  const p = parameters?.[i];
  if (p === undefined || p.dotDotDotToken !== undefined) return refuse(node);
  const sourceFile = p.getSourceFile();
  const type = writtenTypeText(p, sourceFile);
  if (type === undefined) {
    return followedParameter(p) ? CARRY : refuse(node);
  }
  const generic =
    isCallExpression(node) && node.typeArguments === undefined && isTypeParameter(p, type);
  return generic ? CARRY : refuse(node);
}

function declared(
  d: VariableDeclaration | PropertyDeclaration | BindingElement | ParameterDeclaration,
  value: Node,
): Verdict {
  if (value !== d.initializer) return refuse(d);
  if (isBindingElement(d)) return CARRY;
  if (!untyped(d)) return refuse(d);
  if (!isParameterDeclaration(d)) return CARRY;
  return Array.isArray(parameterSources(d, d.getSourceFile())) ? CARRY : refuse(d);
}

function property(p: PropertyAssignment | ShorthandPropertyAssignment): Verdict {
  const literal = p.parent;
  const type = loweredTypeOf(literal.getSourceFile(), literal);
  const d = type?.kind === 'struct' ? declaredNamed(type.name, literal) : undefined;
  const name = isIdentifier(p.name) || isStringLiteral(p.name) ? p.name.text : undefined;
  if (d !== undefined && !isTypeAliasDeclaration(d) && name !== undefined) {
    const member = (d.members as NodeArray<ClassElement | TypeElement>).find(
      (m) => identifierNameOf(m) === name,
    );
    if (
      member !== undefined &&
      (isPropertyDeclaration(member) || isPropertySignatureDeclaration(member))
    ) {
      if (!memberTyped(member, member.getSourceFile())) return CARRY;
      if (!onlySpreadOrPassed(literal)) return refuse(literal, `"${name}" of "${d.name?.text}"`);
    }
  }
  return verdictOf(literal);
}

function onlySpreadOrPassed(literal: Node): boolean {
  const d = outermost(literal).parent;
  if (!isVariableDeclaration(d) || !isIdentifier(d.name) || !untyped(d)) return false;
  return identifiersNamed(d.getSourceFile(), d.name.text).every(
    (id) =>
      id === d.name ||
      declarationOf(id.text, id) !== d ||
      isSpreadAssignment(id.parent) ||
      isCallExpression(id.parent),
  );
}

export function outermost(node: Node): Node {
  return isParenthesizedExpression(node.parent) ? outermost(node.parent) : node;
}

export function verdictOf(node: Node): Verdict {
  const value = outermost(node);
  const consumer = value.parent;
  switch (consumer.kind) {
    case K.NonNullExpression:
    case K.SatisfiesExpression:
      return CARRY;
    case K.BinaryExpression:
      return binary(consumer as BinaryExpression, value);
    case K.PrefixUnaryExpression:
    case K.PostfixUnaryExpression: {
      const unary = consumer as PrefixUnaryExpression | PostfixUnaryExpression;
      if (unary.operator === K.PlusPlusToken || unary.operator === K.MinusMinusToken) {
        return storedInto(unary.operand) ? CARRY : refuse(unary);
      }
      if (unary.operator === K.PlusToken) return CARRY;
      return unary.operator === K.MinusToken || unary.operator === K.TildeToken
        ? computed(unary, [unary.operand])
        : refuse(unary);
    }
    case K.ConditionalExpression: {
      const c = consumer as ConditionalExpression;
      return value === c.condition ? refuse(c) : followed(c) ? CARRY : refuse(c);
    }
    case K.ExpressionStatement:
    case K.VoidExpression:
      return DISCARD;
    case K.ForStatement: {
      const loop = consumer as ForStatement;
      return value === loop.incrementor || value === loop.initializer ? DISCARD : refuse(loop);
    }
    case K.ForOfStatement:
      return value === (consumer as ForOfStatement).expression ? CARRY : refuse(consumer);
    case K.CallExpression:
    case K.NewExpression:
      return argument(consumer as CallExpression | NewExpression, value);
    case K.PropertyAccessExpression:
    case K.ElementAccessExpression: {
      const access = consumer as PropertyAccessExpression | ElementAccessExpression;
      return value === access.expression && (isAggregate(access.expression) || followed(access))
        ? CARRY
        : refuse(access);
    }
    case K.VariableDeclaration:
    case K.PropertyDeclaration:
    case K.BindingElement:
    case K.Parameter:
      return declared(consumer as VariableDeclaration, value);
    case K.ReturnStatement: {
      const f = functionAround(consumer);
      return f === undefined ? refuse(consumer) : resultOf(f, consumer, value);
    }
    case K.ArrowFunction:
      return resultOf(consumer as ArrowFunction, consumer, value);
    case K.ArrayLiteralExpression:
      return verdictOf(consumer);
    case K.PropertyAssignment:
    case K.ShorthandPropertyAssignment:
      return property(consumer as PropertyAssignment | ShorthandPropertyAssignment);
    case K.SpreadAssignment:
      return verdictOf(consumer.parent);
    case K.SpreadElement:
      return isArrayLiteralExpression(consumer.parent)
        ? verdictOf(consumer.parent)
        : refuse(consumer.parent);
    default:
      return refuse(consumer);
  }
}
