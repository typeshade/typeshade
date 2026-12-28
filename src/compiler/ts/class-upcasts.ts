// Implements: Rule 8.9 (docs/language-design.md; traced in reqs/).
import { hasNoWrittenResult } from './abstract-const.js';
import { logicalTypeKey as typeKey } from './optional.js';
import { SyntaxKind } from 'typescript/ast';
import type { Expression, Node, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isAsExpression,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isConstructorDeclaration,
  isElementAccessExpression,
  isFunctionDeclaration,
  isFunctionLike,
  isIdentifier,
  isNewExpression,
  isNonNullExpression,
  isParameterDeclaration,
  isParenthesizedExpression,
  isPostfixUnaryExpression,
  isPrefixUnaryExpression,
  isPropertyAccessExpression,
  isTypeAssertion,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { Expr } from '../../core/ir/nodes.js';
import type { ShaderType } from '../../core/ir/types.js';
import { structT } from '../../core/ir/types.js';
import type { LoweringScope } from './context.js';
import { mapTsTypeToShaderType } from './type-map.js';
import { classUpcast, liftedToTagged, stepToUntagged } from './tagged/lost-classes.js';
import { isTaggedBase, wantTag } from './tagged/state.js';
import { liftToTagged } from './tagged/convert.js';
import { isFreshObject, mayTag, tagEligible } from './tagged/eligible.js';
import { classFunctionOf } from './lower/class-methods/model.js';
import { declarationOf } from './lower/closures.js';
import type { ClassFunction } from './lower/class-methods/model.js';

function strip(node: Expression): Expression {
  return isParenthesizedExpression(node) || isNonNullExpression(node)
    ? strip(node.expression)
    : node;
}

function sourceType(
  input: Expression,
  scope: LoweringScope,
  sourceFile: SourceFile,
  seen = new Set<Node>(),
): ShaderType | undefined {
  const node = strip(input);
  if (seen.has(node)) return undefined;
  seen.add(node);
  if (isIdentifier(node)) {
    const decl = declarationOf(node);
    if (decl !== undefined && (isVariableDeclaration(decl) || isParameterDeclaration(decl))) {
      if (decl.type !== undefined) return mapTsTypeToShaderType(decl.type, sourceFile, []);
      if (decl.initializer !== undefined)
        return sourceType(decl.initializer, scope, sourceFile, seen);
    }
  }
  if (node.kind === SyntaxKind.ThisKeyword) {
    for (let at: Node | undefined = node.parent; at; at = at.parent) {
      if (isClassDeclaration(at)) {
        const origin = scope.classOrigins().find((s) => s.classNode === at);
        return origin === undefined ? undefined : structT(origin.decl.name);
      }
    }
  }
  if (isNewExpression(node)) {
    const text = node.expression.getText(sourceFile);
    const origins = scope
      .classOrigins()
      .filter((s) => s.classNode?.name?.text === text || s.decl.name === text.replaceAll('.', '_'));
    if (origins.length === 1) return structT(origins[0]!.decl.name);
  }
  if (isPropertyAccessExpression(node)) {
    const base = sourceType(node.expression, scope, sourceFile, seen);
    if (base?.kind === 'struct') return scope.fieldType(base.name, node.name.text);
  }
  if (isElementAccessExpression(node)) {
    const base = sourceType(node.expression, scope, sourceFile, seen);
    if (base?.kind === 'array') return base.elem;
  }
  if (isAsExpression(node) || isTypeAssertion(node))
    return mapTsTypeToShaderType(node.type, sourceFile, []);
  if (isCallExpression(node) && isIdentifier(node.expression)) {
    const decl = declarationOf(node.expression);
    if (
      decl !== undefined &&
      isFunctionDeclaration(decl) &&
      decl.type !== undefined &&
      !hasNoWrittenResult(decl, sourceFile)
    )
      return mapTsTypeToShaderType(decl.type, sourceFile, []);
  }
  return undefined;
}

function writtenTarget(node: Node): Expression | undefined {
  if (
    isBinaryExpression(node) &&
    node.operatorToken.kind >= SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= SyntaxKind.LastAssignment
  )
    return node.left;
  if (
    (isPrefixUnaryExpression(node) || isPostfixUnaryExpression(node)) &&
    (node.operator === SyntaxKind.PlusPlusToken || node.operator === SyntaxKind.MinusMinusToken)
  )
    return node.operand;
  return undefined;
}

function constructorInitialization(node: PropertyAccessExpression): boolean {
  if (strip(node.expression).kind !== SyntaxKind.ThisKeyword) return false;
  for (let at: Node | undefined = node.parent; at; at = at.parent) {
    if (isConstructorDeclaration(at)) return true;
    if (isFunctionLike(at)) return false;
  }
  return false;
}

export function projectedWrites(
  base: string,
  fields: ReadonlySet<string>,
  scope: LoweringScope,
  sourceFile: SourceFile,
): boolean {
  let unsafe = false;
  const related = (name: string): boolean => name === base || scope.extendsStruct(name, base);
  const aliasesField = (input: Expression, seen = new Set<Node>()): boolean => {
    const node = strip(input);
    if (seen.has(node)) return false;
    seen.add(node);
    if (isIdentifier(node)) {
      const decl = declarationOf(node);
      return decl !== undefined && isVariableDeclaration(decl) && decl.initializer !== undefined
        ? aliasesField(decl.initializer, seen)
        : false;
    }
    if (isPropertyAccessExpression(node)) {
      if (fields.has(node.name.text)) {
        const receiver = sourceType(node.expression, scope, sourceFile);
        if (receiver === undefined || (receiver.kind === 'struct' && related(receiver.name)))
          return true;
      }
      return aliasesField(node.expression, seen);
    }
    return isElementAccessExpression(node) && aliasesField(node.expression, seen);
  };
  const inspectTarget = (target: Expression): void => {
    let at = strip(target);
    if (
      (isPropertyAccessExpression(at) || isElementAccessExpression(at)) &&
      aliasesField(at.expression)
    )
      unsafe = true;
    while (isPropertyAccessExpression(at) || isElementAccessExpression(at)) {
      if (isPropertyAccessExpression(at) && fields.has(at.name.text)) {
        const receiver = sourceType(at.expression, scope, sourceFile);
        if (receiver === undefined || (receiver.kind === 'struct' && related(receiver.name))) {
          if (at !== strip(target) || !constructorInitialization(at)) unsafe = true;
        }
      }
      at = strip(at.expression);
    }
  };
  const visit = (node: Node): void => {
    if (unsafe) return;
    const target = writtenTarget(node);
    if (target !== undefined) inspectTarget(target);
    node.forEachChild(visit);
  };
  visit(sourceFile);
  return unsafe;
}

function equivalentMethods(base: string, derived: string, scope: LoweringScope): boolean {
  const functions = scope
    .allCallees()
    .map(classFunctionOf)
    .filter((f): f is ClassFunction => f !== undefined);
  const methods = (name: string): ClassFunction[] =>
    functions.filter((f) => f.struct.decl.name === name && f.kind === 'method');
  const wanted = methods(base);
  const actual = methods(derived);
  if (scope.classOrigins().find((s) => s.decl.name === base)?.abstract) return false;
  for (const fn of wanted) {
    const match = actual.find((f) => f.member === fn.member && f.accessor === fn.accessor);
    if (
      match === undefined ||
      fn.node !== match.node ||
      fn.mutates ||
      match.mutates ||
      fn.returnsThis
    )
      return false;
  }
  for (const fn of actual) {
    if (fn.mutates) return false;
    if (fn.node === undefined) continue;
    let escapes = false;
    const visit = (node: Node): void => {
      if (node.kind === SyntaxKind.ThisKeyword) {
        let parent: Node = node.parent;
        while (isParenthesizedExpression(parent)) parent = parent.parent;
        if (!isPropertyAccessExpression(parent) || parent.expression !== node) escapes = true;
      }
      node.forEachChild(visit);
    };
    visit(fn.node);
    if (escapes) return false;
  }
  return true;
}

export function readonlyClassUpcast(
  expr: Expr,
  want: ShaderType | undefined,
  node: Node,
  scope: LoweringScope,
  sourceFile: SourceFile,
  use: Node | 'any' = node,
): Expr {
  if (want?.kind !== 'struct' || expr.type.kind !== 'struct' || expr.type.name === want.name)
    return expr;
  const derived = expr.type.name;
  const base = want.name;
  if (!scope.extendsStruct(derived, base)) return expr;
  classUpcast(derived, sourceFile, scope);
  if (isTaggedBase(sourceFile, base)) {
    if (!isFreshObject(expr)) liftedToTagged(derived, sourceFile, scope);
    return (
      (mayTag(expr, base, scope, sourceFile)
        ? liftToTagged(expr, derived, base, scope)
        : undefined) ?? expr
    );
  }
  const origin = scope.classOrigins().find((s) => s.decl.name === base);
  const concrete = scope.classOrigins().find((s) => s.decl.name === derived);
  if (origin?.spelling !== 'class' || concrete?.spelling !== 'class') return expr;
  if (!equivalentMethods(base, derived, scope))
    return tagged(expr, derived, base, scope, sourceFile);
  const fields = scope.structByName(base)?.fields;
  if (
    fields === undefined ||
    fields.some((f) => typeKey(scope.fieldType(derived, f.name) ?? want) !== typeKey(f.type))
  )
    return expr;
  if (projectedWrites(base, new Set(fields.map((f) => f.name)), scope, sourceFile)) return expr;
  stepToUntagged(
    { from: derived, to: base, down: false, fresh: isFreshObject(expr), node, use },
    sourceFile,
    scope,
  );
  const from = expr.type;
  const helper = scope.buildFunction(
    `class-upcast:${derived}:${base}`,
    `${derived}_as_${base}`,
    `${derived} as ${base}`,
    [],
    (name) => ({
      name,
      params: [{ name: 'value', type: from }],
      ret: want,
      body: [
        {
          s: 'return',
          expr: {
            op: 'construct',
            type: want,
            args: fields.map((f) => ({
              op: 'member',
              type: f.type,
              field: f.name,
              base: { op: 'param', name: 'value', type: from },
            })),
          },
        },
      ],
    }),
  );
  return helper === undefined
    ? expr
    : { op: 'call', type: want, fn: helper.name, declRef: helper, args: [expr] };
}

function tagged(
  expr: Expr,
  derived: string,
  base: string,
  scope: LoweringScope,
  sourceFile: SourceFile,
): Expr {
  if (tagEligible(base, scope) && mayTag(expr, base, scope, sourceFile)) wantTag(sourceFile, base);
  void derived;
  return expr;
}
