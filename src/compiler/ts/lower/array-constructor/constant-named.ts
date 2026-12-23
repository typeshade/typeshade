import { NodeFlags } from 'typescript/ast';
import type {
  EntityName,
  Expression,
  ModuleDeclaration,
  Node,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isQualifiedName,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { namespaceBeside, valueDeclaredIn } from '../../declared-name.js';
import { declarationOf } from '../closures.js';

type Named = Expression | EntityName;

export function declarationNamed(e: Named): Node | undefined {
  if (isIdentifier(e)) return declarationOf(e);
  if (isQualifiedName(e)) return memberNamed(e.left, e.right.text);
  return isPropertyAccessExpression(e) ? memberNamed(e.expression, e.name.text) : undefined;
}

function memberNamed(owner: Named, member: string): Node | undefined {
  const namespace = namespaceNamed(owner);
  return namespace && valueDeclaredIn(namespace, member);
}

function namespaceNamed(e: Named): ModuleDeclaration | undefined {
  const d = declarationNamed(e);
  if (d === undefined || isModuleDeclaration(d)) return d;
  return isClassDeclaration(d) || isFunctionDeclaration(d) || isEnumDeclaration(d)
    ? namespaceBeside(d)
    : undefined;
}

export const isConstant = (d: Node | undefined): d is VariableDeclaration =>
  d !== undefined && isVariableDeclaration(d) && (d.parent.flags & NodeFlags.Const) !== 0;

export const isOverride = (d: VariableDeclaration): boolean =>
  d.type !== undefined &&
  isTypeReferenceNode(d.type) &&
  isIdentifier(d.type.typeName) &&
  d.type.typeName.text === 'override';

export function constantNamed(e: Named): VariableDeclaration | undefined {
  const d = declarationNamed(e);
  return isConstant(d) && !isOverride(d) ? d : undefined;
}

export function isEnumMember(e: Named): boolean {
  const owner = isQualifiedName(e) ? declarationNamed(e.left) : undefined;
  return owner !== undefined && isEnumDeclaration(owner);
}
