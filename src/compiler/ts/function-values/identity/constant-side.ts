// Implements: Rule 8.17 (docs/language-design.md; traced in reqs/).
import { NodeFlags, type Expression, type Node } from 'typescript/ast';
import {
  isArrowFunction,
  isBinaryExpression,
  isClassDeclaration,
  isDecorator,
  isExpressionWithTypeArguments,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
  isVariableDeclarationList,
} from 'typescript/ast/is';
import { f32T, voidT } from '../../../../core/ir/types.js';
import type { Expr } from '../../../../core/ir/nodes.js';
import { isStaticMember } from '../../class-names/member-modifiers.js';
import { declarationNamed, declaredIn, functionAround } from '../../lower/closures.js';
import { functionValueT } from '../registry.js';
import { comparedFunction, originAt } from './origin.js';
import { unwrapped } from './unwrapped.js';

function memberOf(owner: Node, name: string, seen: Set<Node>): Node | undefined {
  if (seen.has(owner)) return undefined;
  seen.add(owner);
  if (isModuleDeclaration(owner)) {
    if (owner.body === undefined || !isModuleBlock(owner.body)) return undefined;
    return functionAt(declaredIn(owner.body.statements, name), seen);
  }
  if (!isClassDeclaration(owner)) return undefined;
  const own = owner.members.find(
    (m) =>
      (isMethodDeclaration(m) || isPropertyDeclaration(m)) &&
      isStaticMember(m) &&
      isIdentifier(m.name) &&
      m.name.text === name,
  );
  if (own !== undefined) {
    if (isMethodDeclaration(own)) return own;
    const init = isPropertyDeclaration(own) ? own.initializer : undefined;
    return init && constantFunction(init, seen);
  }
  const base = owner.heritageClauses
    ?.flatMap((c) => [...c.types])
    .find(isExpressionWithTypeArguments);
  if (base === undefined || !isIdentifier(base.expression)) return undefined;
  const above = declarationNamed(base.expression.text, base.expression);
  return above && memberOf(above, name, seen);
}

function functionAt(decl: Node | undefined, seen: Set<Node>): Node | undefined {
  if (decl === undefined || seen.has(decl)) return undefined;
  seen.add(decl);
  if (isFunctionDeclaration(decl)) {
    return decl.body && !decl.modifiers?.some(isDecorator) ? decl : undefined;
  }
  if (!isVariableDeclaration(decl) || functionAround(decl) !== undefined) return undefined;
  const list = decl.parent;
  if (!isVariableDeclarationList(list) || (list.flags & NodeFlags.Const) === 0) return undefined;
  return decl.initializer && constantFunction(decl.initializer, seen);
}

function constantFunction(x: Expression, seen: Set<Node>): Node | undefined {
  const at = unwrapped(x);
  if (isArrowFunction(at) || isFunctionExpression(at)) return at;
  if (isIdentifier(at)) return functionAt(declarationNamed(at.text, at), seen);
  if (!isPropertyAccessExpression(at) || !isIdentifier(at.expression)) return undefined;
  const owner = declarationNamed(at.expression.text, at.expression);
  return owner && memberOf(owner, at.name.text, seen);
}

export function constantSide(side: Expression): Expr | undefined {
  let at: Node = side;
  while (isParenthesizedExpression(at.parent)) at = at.parent;
  const whole = at.parent;
  if (!isBinaryExpression(whole)) return undefined;
  if (![whole.left, whole.right].every((s) => constantFunction(s, new Set()))) return undefined;
  const node = constantFunction(side, new Set())!;
  return comparedFunction(functionValueT({ params: [f32T], ret: voidT }), originAt(node));
}
