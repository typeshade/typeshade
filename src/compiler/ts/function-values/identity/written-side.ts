// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { SyntaxKind, NodeFlags } from 'typescript/ast';
import type { Expression, Identifier, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isAsExpression,
  isIdentifier,
  isNonNullExpression,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSatisfiesExpression,
  isTypeAssertion,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { f32T, voidT } from '../../../../core/ir/types.js';
import type { LoweringScope } from '../../context.js';
import { functionAround, variableRead } from '../../lower/closures.js';
import { isFieldFunction } from '../../structs/field-function.js';
import { memberFunctionOf } from '../../lower/class-access/checks.js';
import { declaresFunction } from '../../lower/local-functions/model.js';
import { namesAVariable } from '../../lower/local-functions/named-callee.js';
import { calleeNamed } from '../named.js';
import { functionValueT } from '../registry.js';
import { functionValueEligible } from '../value.js';
import { staticMethodOf } from '../written-function.js';
import { comparedFunction, originOf, templateOf, originAt, type Origin } from './origin.js';

function unwrapped(x: Expression): Expression {
  return isParenthesizedExpression(x) ||
    isAsExpression(x) ||
    isSatisfiesExpression(x) ||
    isTypeAssertion(x) ||
    isNonNullExpression(x)
    ? unwrapped(x.expression)
    : x;
}

function constInitializer(id: Identifier, sourceFile: SourceFile): Expression | undefined {
  const decl = variableRead(id);
  if (decl === undefined || !isVariableDeclaration(decl) || declaresFunction(decl))
    return undefined;
  if (functionAround(decl) === undefined || decl.initializer === undefined) return undefined;
  const list = decl.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return undefined;
  const early = id.getStart(sourceFile) < decl.end && functionAround(id) === functionAround(decl);
  return early ? undefined : decl.initializer;
}

function written(
  decl: FuncDecl | undefined,
  at: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const origin = decl && originOf(decl);
  if (decl === undefined || origin === undefined) return undefined;
  if (!scope.calleeReady(decl, at, sourceFile, []) || !functionValueEligible(decl))
    return undefined;
  const own = decl.params.slice(scope.capturesOf(decl.name).length);
  return comparedFunction(
    functionValueT({ params: own.map((p) => p.type), ret: decl.ret }),
    origin,
  );
}

function generic(id: Identifier, sourceFile: SourceFile, scope: LoweringScope): Expr | undefined {
  if (namesAVariable(id, scope)) return undefined;
  const emitted = scope.genericName(id.text);
  const node = emitted === undefined ? undefined : templateOf(sourceFile, emitted);
  if (node === undefined) return undefined;
  return comparedFunction(functionValueT({ params: [f32T], ret: voidT }), originAt(node));
}

function methodSide(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const named = calleeNamed(node, sourceFile, scope);
  if (named !== undefined) return written(named, node, sourceFile, scope);
  const found = staticMethodOf(node, scope);
  if (found !== undefined) return written(found.decl, node, sourceFile, scope);
  const on = node.expression;
  if (node.questionDotToken !== undefined) return undefined;
  if (!isIdentifier(on) && on.kind !== SyntaxKind.ThisKeyword) return undefined;
  if (isIdentifier(on) && scope.resolve(on.text) === undefined) return undefined;
  const receiver = scope.withoutTrace(() => scope.lower.expression(on, sourceFile, scope, []));
  if (receiver?.type.kind !== 'struct') return undefined;
  const owner = receiver.type.name;
  const member = memberFunctionOf(owner, node.name.text, 'method', scope);
  if (member?.cf.kind !== 'method' || memberFunctionOf(owner, node.name.text, 'get', scope)) {
    return undefined;
  }
  if (isFieldFunction(member.cf.node)) return undefined;
  const origin: Origin = { kind: 'method', name: node.name.text };
  const own = member.decl.params.slice(1).map((p) => p.type);
  return comparedFunction(functionValueT({ params: own, ret: member.decl.ret }), origin);
}

export function writtenSide(
  side: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const x = unwrapped(side);
  if (isPropertyAccessExpression(x)) return methodSide(x, sourceFile, scope);
  if (!isIdentifier(x)) return undefined;
  const through = constInitializer(x, sourceFile);
  if (through !== undefined) {
    const found = writtenSide(through, sourceFile, scope);
    if (found !== undefined) return found;
  }
  if (namesAVariable(x, scope)) return undefined;
  return (
    written(scope.resolveCallee(x.text), x, sourceFile, scope) ?? generic(x, sourceFile, scope)
  );
}
