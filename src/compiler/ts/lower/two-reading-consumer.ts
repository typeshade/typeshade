// Implements: Rule 5.1 (docs/language-design.md; traced in reqs/).
import ts from 'typescript';
import { memberTyped, readingsFrom } from '../abstract-const.js';
import { calleeAt } from '../abstract-const/callee-at.js';
import { incongruentReading } from '../abstract-const/exact-product.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { identifiersNamed } from '../abstract-const/syntax-lookup.js';
import { walkDeclarationOf } from '../abstract-const/walk-declaration.js';
import { parameterSources } from '../abstract-const/parameter-sources.js';
import { writtenResultText, writtenTypeText } from '../abstract-const/written-syntax.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { calleeOf } from './written-callee.js';
import { declaredNamed } from './written-members.js';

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

export type { Verdict } from './two-reading-operator.js';

const K = ts.SyntaxKind;

function resultOf(f: ts.SignatureDeclaration, at: ts.Node, value: ts.Node): Verdict {
  if (isGenericTyped(value)) return CARRY;
  const result = writtenResultText(f, f.getSourceFile());
  if (result !== undefined) return isTypeParameter(value, result) ? CARRY : refuse(at);
  if (ts.isMethodDeclaration(f) || ts.isGetAccessorDeclaration(f)) return CARRY;
  if (ts.isFunctionDeclaration(f)) return CARRY;
  if (!ts.isArrowFunction(f) && !ts.isFunctionExpression(f)) return refuse(at);
  const holder = f.parent;
  if (ts.isVariableDeclaration(holder) && ts.isIdentifier(holder.name)) return CARRY;
  if (ts.isCallExpression(holder) && ts.isPropertyAccessExpression(holder.expression)) {
    const name = holder.expression.name.text;
    if (name === 'reduce' || name === 'map') return CARRY;
    if (name === 'forEach') return DISCARD;
  }
  return refuse(at);
}

function functionAround(node: ts.Node): ts.SignatureDeclaration | undefined {
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) return n as ts.SignatureDeclaration;
  }
  return undefined;
}

const builtin = (callee: ts.Identifier): boolean =>
  calleeAt(callee.text, callee) === undefined &&
  walkDeclarationOf(callee.text, callee) === undefined;

function followedParameter(p: ts.ParameterDeclaration): boolean {
  const sourceFile = p.getSourceFile();
  const sources = parameterSources(p, sourceFile);
  if (Array.isArray(sources)) return true;
  if (sources !== 'escapes' || !ts.isIdentifier(p.name)) return false;
  return identifiersNamed(sourceFile, p.name.text).some(
    (id) => id !== p.name && declarationOf(id.text, id) === p && followed(id),
  );
}

function laterArrow(callee: ts.Expression): ts.SignatureDeclaration | undefined {
  if (!ts.isIdentifier(callee)) return undefined;
  const d = walkDeclarationOf(callee.text, callee);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.initializer === undefined) {
    return undefined;
  }
  const f = skip(d.initializer);
  return ts.isArrowFunction(f) || ts.isFunctionExpression(f) ? f : undefined;
}

const isCongruent = (value: ts.Expression): boolean =>
  !readingsFrom(value).some(incongruentReading);

function argument(node: ts.CallExpression | ts.NewExpression, value: ts.Node): Verdict {
  const callee = node.expression;
  if (value === callee) return CARRY;
  const i = node.arguments?.indexOf(value as ts.Expression) ?? -1;
  if (ts.isIdentifier(callee) && builtin(callee)) {
    if (/^(u32|i32)$/.test(callee.text)) {
      return isCongruent(value as ts.Expression) ? AGREE : refuse(node);
    }
    if (
      i >= 0 &&
      !(callee.text === 'select' && i === 2) &&
      readingsFrom(node).some((x) => x.tree)
    ) {
      return CARRY;
    }
    if (callee.text === 'array' && node.typeArguments === undefined) return verdictOf(node);
    return refuse(node);
  }
  if (ts.isPropertyAccessExpression(callee)) {
    const receiver = loweredTypeOf(node.getSourceFile(), callee.expression);
    if (receiver?.kind === 'array') {
      const name = callee.name.text;
      if (name === 'reduce' && i === 1) return CARRY;
      const searched = name === 'includes' || name === 'indexOf' || name === 'lastIndexOf';
      const element = receiver.elem.kind === 'scalar' ? receiver.elem.scalar : undefined;
      if (searched && element !== undefined && agreesAt(value as ts.Expression, element)) {
        return AGREE;
      }
    }
  }
  const target = calleeOf(node) ?? laterArrow(callee);
  const parameters = target?.parameters.filter(
    (p) => !(ts.isIdentifier(p.name) && p.name.text === 'this'),
  );
  const p = parameters?.[i];
  if (p === undefined || p.dotDotDotToken !== undefined) return refuse(node);
  const sourceFile = p.getSourceFile();
  const type = writtenTypeText(p, sourceFile);
  if (type === undefined) {
    return followedParameter(p) ? CARRY : refuse(node);
  }
  const generic =
    ts.isCallExpression(node) && node.typeArguments === undefined && isTypeParameter(p, type);
  return generic ? CARRY : refuse(node);
}

function declared(
  d: ts.VariableDeclaration | ts.PropertyDeclaration | ts.BindingElement | ts.ParameterDeclaration,
  value: ts.Node,
): Verdict {
  if (value !== d.initializer) return refuse(d);
  if (ts.isBindingElement(d)) return CARRY;
  if (!untyped(d)) return refuse(d);
  if (!ts.isParameter(d)) return CARRY;
  return Array.isArray(parameterSources(d, d.getSourceFile())) ? CARRY : refuse(d);
}

function property(p: ts.PropertyAssignment | ts.ShorthandPropertyAssignment): Verdict {
  const literal = p.parent;
  const type = loweredTypeOf(literal.getSourceFile(), literal);
  const d = type?.kind === 'struct' ? declaredNamed(type.name, literal) : undefined;
  const name = ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) ? p.name.text : undefined;
  if (d !== undefined && !ts.isTypeAliasDeclaration(d) && name !== undefined) {
    const member = (d.members as ts.NodeArray<ts.ClassElement | ts.TypeElement>).find(
      (m) => m.name !== undefined && ts.isIdentifier(m.name) && m.name.text === name,
    );
    if (
      member !== undefined &&
      (ts.isPropertyDeclaration(member) || ts.isPropertySignature(member))
    ) {
      if (!memberTyped(member, member.getSourceFile())) return CARRY;
      if (!onlySpreadOrPassed(literal)) return refuse(literal, `"${name}" of "${d.name?.text}"`);
    }
  }
  return verdictOf(literal);
}

function onlySpreadOrPassed(literal: ts.Node): boolean {
  const d = outermost(literal).parent;
  if (!ts.isVariableDeclaration(d) || !ts.isIdentifier(d.name) || !untyped(d)) return false;
  return identifiersNamed(d.getSourceFile(), d.name.text).every(
    (id) =>
      id === d.name ||
      declarationOf(id.text, id) !== d ||
      ts.isSpreadAssignment(id.parent) ||
      ts.isCallExpression(id.parent),
  );
}

export function outermost(node: ts.Node): ts.Node {
  return ts.isParenthesizedExpression(node.parent) ? outermost(node.parent) : node;
}

export function verdictOf(node: ts.Node): Verdict {
  const value = outermost(node);
  const consumer = value.parent;
  switch (consumer.kind) {
    case K.NonNullExpression:
    case K.SatisfiesExpression:
      return CARRY;
    case K.BinaryExpression:
      return binary(consumer as ts.BinaryExpression, value);
    case K.PrefixUnaryExpression:
    case K.PostfixUnaryExpression: {
      const unary = consumer as ts.PrefixUnaryExpression | ts.PostfixUnaryExpression;
      if (unary.operator === K.PlusPlusToken || unary.operator === K.MinusMinusToken) {
        return storedInto(unary.operand) ? CARRY : refuse(unary);
      }
      if (unary.operator === K.PlusToken) return CARRY;
      return unary.operator === K.MinusToken || unary.operator === K.TildeToken
        ? computed(unary, [unary.operand])
        : refuse(unary);
    }
    case K.ConditionalExpression: {
      const c = consumer as ts.ConditionalExpression;
      return value === c.condition ? refuse(c) : followed(c) ? CARRY : refuse(c);
    }
    case K.ExpressionStatement:
    case K.VoidExpression:
      return DISCARD;
    case K.ForStatement: {
      const loop = consumer as ts.ForStatement;
      return value === loop.incrementor || value === loop.initializer ? DISCARD : refuse(loop);
    }
    case K.ForOfStatement:
      return value === (consumer as ts.ForOfStatement).expression ? CARRY : refuse(consumer);
    case K.CallExpression:
    case K.NewExpression:
      return argument(consumer as ts.CallExpression | ts.NewExpression, value);
    case K.PropertyAccessExpression:
    case K.ElementAccessExpression: {
      const access = consumer as ts.PropertyAccessExpression | ts.ElementAccessExpression;
      return value === access.expression && (isAggregate(access.expression) || followed(access))
        ? CARRY
        : refuse(access);
    }
    case K.VariableDeclaration:
    case K.PropertyDeclaration:
    case K.BindingElement:
    case K.Parameter:
      return declared(consumer as ts.VariableDeclaration, value);
    case K.ReturnStatement: {
      const f = functionAround(consumer);
      return f === undefined ? refuse(consumer) : resultOf(f, consumer, value);
    }
    case K.ArrowFunction:
      return resultOf(consumer as ts.ArrowFunction, consumer, value);
    case K.ArrayLiteralExpression:
      return verdictOf(consumer);
    case K.PropertyAssignment:
    case K.ShorthandPropertyAssignment:
      return property(consumer as ts.PropertyAssignment | ts.ShorthandPropertyAssignment);
    case K.SpreadAssignment:
      return verdictOf(consumer.parent);
    case K.SpreadElement:
      return ts.isArrayLiteralExpression(consumer.parent)
        ? verdictOf(consumer.parent)
        : refuse(consumer.parent);
    default:
      return refuse(consumer);
  }
}
