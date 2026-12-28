// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import { optionalInner } from '../../optional.js';
import { comparedDeclaration, constantSide } from './constant-side.js';
import { declaredFunction, type ThisClass } from './nearest.js';
import { unwrapped } from './unwrapped.js';
import { SyntaxKind, NodeFlags } from 'typescript/ast';
import type { Expression, Identifier, PropertyAccessExpression, SourceFile } from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionExpression,
  isIdentifier,
  isPropertyAccessExpression,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import type { Expr, FuncDecl } from '../../../../core/ir/nodes.js';
import { f32T, voidT } from '../../../../core/ir/types.js';
import { fileFunctionsOf, type LoweringScope } from '../../context.js';
import { emittedCallee } from '../../emitted-callee.js';
import { genericMemberAt } from '../../function-constants/static-holders.js';
import { declarationNamed, functionAround, variableRead } from '../../lower/closures.js';
import { isFieldFunction } from '../../structs/field-function.js';
import { memberFunctionOf } from '../../lower/class-access/checks.js';
import { declaresFunction } from '../../lower/local-functions/declares-function.js';
import { namesAVariable } from '../../lower/local-functions/named-callee.js';
import { calleeNamed } from '../named.js';
import { functionValueT, isFunctionValue } from '../registry.js';
import { functionValueEligible } from '../value.js';
import { staticMethodOf } from '../written-function.js';
import { comparedFunction, originOf, templateOf, originAt, type Origin } from './origin.js';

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
  return genericNamed(scope.genericName(id.text), id, sourceFile, scope);
}

function genericNamed(
  emitted: string | undefined,
  at: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  if (emitted === undefined) return undefined;
  const method = emittedCallee(scope, emitted);
  if (method !== undefined) return written(method, at, sourceFile, scope);
  const node = templateOf(sourceFile, emitted);
  if (node === undefined) return undefined;
  return comparedFunction(functionValueT({ params: [f32T], ret: voidT }), originAt(node));
}

function genericMember(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const emitted = genericMemberAt(node, sourceFile, scope);
  if (emitted === undefined) return undefined;
  const target = fileFunctionsOf(scope.calleeTable()).genericAliases.get(emitted) ?? emitted;
  return genericNamed(target, node, sourceFile, scope);
}

function methodSide(
  node: PropertyAccessExpression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): Expr | undefined {
  const named = calleeNamed(node, sourceFile, scope);
  if (named !== undefined) return written(named, node, sourceFile, scope);
  const generic = genericMember(node, sourceFile, scope);
  if (generic !== undefined) return generic;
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

function heldArrow(id: Identifier, held: Expression, scope: LoweringScope): Expr | undefined {
  if (!isArrowFunction(held) && !isFunctionExpression(held)) return undefined;
  const type = scope.resolve(id.text)?.type;
  const value = optionalInner(type) ?? type;
  return value && isFunctionValue(value) ? comparedFunction(value, originAt(held)) : undefined;
}

function rootName(x: Expression): Identifier | undefined {
  if (isPropertyAccessExpression(x)) return rootName(x.expression);
  return isIdentifier(x) ? x : undefined;
}

function shadowed(
  id: Identifier,
  use: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
): { readonly found: Expr | undefined } | undefined {
  const meant = declarationNamed(id.text, id);
  if (meant === declarationNamed(id.text, use)) return undefined;
  const top = meant === undefined || functionAround(meant) === undefined;
  const decl = top ? scope.resolveFileCallee(id.text) : undefined;
  return { found: written(decl, id, sourceFile, scope) };
}

function loweredSide(
  side: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  use?: Expression,
): Expr | undefined {
  const x = unwrapped(side);
  if (isPropertyAccessExpression(x)) {
    const root = rootName(x);
    const hidden = use && root && shadowed(root, use, sourceFile, scope);
    return hidden ? undefined : methodSide(x, sourceFile, scope);
  }
  if (!isIdentifier(x)) return undefined;
  const hidden = use && shadowed(x, use, sourceFile, scope);
  if (hidden !== undefined) return hidden.found;
  const through = constInitializer(x, sourceFile);
  const own = through && heldArrow(x, unwrapped(through), scope);
  if (own !== undefined) return own;
  if (through !== undefined) {
    const found = writtenSide(through, sourceFile, scope, use ?? x);
    if (found !== undefined) return found;
  }
  if (namesAVariable(x, scope)) return undefined;
  return (
    written(scope.resolveCallee(x.text), x, sourceFile, scope) ?? generic(x, sourceFile, scope)
  );
}

export function thisClass(scope: LoweringScope): ThisClass {
  return () => {
    const name = scope.resolve('this') === undefined ? scope.staticClass() : undefined;
    return scope.classOrigins().find((s) => s.decl.name === name)?.classNode;
  };
}

export function writtenSide(
  side: Expression,
  sourceFile: SourceFile,
  scope: LoweringScope,
  use?: Expression,
): Expr | undefined {
  if (scope.moduleScopeKind() === 'constant') return constantSide(side);
  const lowered = loweredSide(side, sourceFile, scope, use);
  const node = declaredFunction(unwrapped(side), thisClass(scope));
  if (node === undefined) return lowered;
  return lowered ? comparedFunction(lowered.type, originAt(node)) : comparedDeclaration(node);
}
