import { NodeFlags } from 'typescript/ast';
import type {
  EntityName,
  EnumDeclaration,
  EnumMember,
  Expression,
  Identifier,
  ModuleDeclaration,
  Node,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isEnumDeclaration,
  isFunctionDeclaration,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isPropertyAccessExpression,
  isQualifiedName,
  isSourceFile,
  isTypeReferenceNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { namespaceBeside, valueDeclaredIn } from '../../declared-name.js';
import { declarationOf } from '../closures.js';

type Named = Expression | EntityName;

export function declarationNamed(e: Named): Node | undefined {
  if (isIdentifier(e)) return memberInScope(e) ?? declarationOf(e);
  if (isQualifiedName(e)) return memberNamed(e.left, e.right.text);
  return isPropertyAccessExpression(e) ? memberNamed(e.expression, e.name.text) : undefined;
}

function enumMember(owner: EnumDeclaration, name: string): EnumMember | undefined {
  const home = owner.parent;
  const beside: readonly Node[] =
    isSourceFile(home) || isModuleBlock(home) ? home.statements : [owner];
  return beside
    .filter((d): d is EnumDeclaration => isEnumDeclaration(d) && d.name.text === owner.name.text)
    .flatMap((d) => d.members)
    .find((m) => isIdentifier(m.name) && m.name.text === name);
}

function memberInScope(id: Identifier): EnumMember | undefined {
  let at: Node | undefined = id.parent;
  while (at !== undefined && !isEnumDeclaration(at)) at = at.parent;
  return at && enumMember(at, id.text);
}

function memberNamed(owner: Named, member: string): Node | undefined {
  const d = declarationNamed(owner);
  const own = d !== undefined && isEnumDeclaration(d) ? enumMember(d, member) : undefined;
  if (own !== undefined) return own;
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
