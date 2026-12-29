import type { Expression, Node, PropertyDeclaration } from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isMethodDeclaration,
  isPropertyAccessExpression,
  isPropertyDeclaration,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import { writtenMemberName } from '../class-names/member-names.js';
import { holdsFunction } from '../class-names/method-shape.js';
import { fileValueNamed } from '../file-value.js';
import { declarationOf } from '../lower/closures.js';
import { stageCallOf } from '../stage-call.js';
import { writtenUnder } from '../syntax/written-under.js';

export function holdsFunctionValue(decl: Node, seen = new Set<Node>()): boolean {
  if (isFunctionDeclaration(decl)) return true;
  if (!isVariableDeclaration(decl) || decl.initializer === undefined || seen.has(decl)) {
    return false;
  }
  seen.add(decl);
  const statement = decl.parent.parent;
  if (isVariableStatement(statement) && stageCallOf(statement) !== undefined) return true;
  return givesFunction(decl.initializer, seen);
}

function isHolder(field: PropertyDeclaration, seen: Set<Node>): boolean {
  if (field.initializer === undefined || seen.has(field)) return false;
  seen.add(field);
  return givesFunction(field.initializer, seen);
}

export function givesFunction(expression: Expression, seen = new Set<Node>()): boolean {
  const at = writtenUnder(expression);
  if (isArrowFunction(at) || isFunctionExpression(at)) return true;
  if (isIdentifier(at)) {
    const of = declarationOf(at);
    return of !== undefined && holdsFunctionValue(of, seen);
  }
  if (!isPropertyAccessExpression(at)) return false;
  const root = isIdentifier(at.expression) ? declarationOf(at.expression) : undefined;
  if (root !== undefined && isClassDeclaration(root)) {
    return root.members.some(
      (m) =>
        (isMethodDeclaration(m) || isPropertyDeclaration(m)) &&
        writtenMemberName(m.name) === at.name.text &&
        (isMethodDeclaration(m) || holdsFunction(m) || isHolder(m, seen)),
    );
  }
  const member = fileValueNamed(at);
  return member !== undefined && holdsFunctionValue(member, seen);
}
