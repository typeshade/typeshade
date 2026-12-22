import type {
  Expression,
  Identifier,
  InterfaceDeclaration,
  Node,
  NodeArray,
  TypeAliasDeclaration,
  TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isBlock,
  isIdentifier,
  isInterfaceDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isParenthesizedExpression,
  isPropertyAccessExpression,
  isSourceFile,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { namespaceMember } from '../../namespaces.js';
import { declarationOf } from '../closures.js';

export function unparen(e: Expression): Expression {
  return isParenthesizedExpression(e) ? unparen(e.expression) : e;
}

export function namePath(e: Expression): Identifier[] | undefined {
  if (isIdentifier(e)) return [e];
  if (!isPropertyAccessExpression(e) || !isIdentifier(e.name)) return undefined;
  const head = namePath(unparen(e.expression));
  return head === undefined ? undefined : [...head, e.name];
}

const within = (outer: Node, inner: Node): boolean =>
  inner.pos >= outer.pos && inner.end <= outer.end;

export function scopedDeclaration(id: Identifier): Node | undefined {
  const found = declarationOf(id);
  for (let at: Node | undefined = id.parent; at !== undefined; at = at.parent) {
    if (!isModuleDeclaration(at)) continue;
    if (found !== undefined && within(at, found)) return found;
    const hit = namespaceMember(at, id.text, id);
    if (hit !== undefined) return hit;
  }
  return found;
}

export function typeNamed(
  at: Node,
  name: string,
): InterfaceDeclaration | TypeAliasDeclaration | 'type parameter' | undefined {
  for (let n: Node | undefined = at.parent; n !== undefined; n = n.parent) {
    const params = (n as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters;
    if (params?.some((p) => p.name.text === name)) return 'type parameter';
    if (isSourceFile(n) || isModuleBlock(n) || isBlock(n)) {
      for (const st of n.statements) {
        if ((isInterfaceDeclaration(st) || isTypeAliasDeclaration(st)) && st.name.text === name) {
          return st;
        }
      }
    }
  }
  return undefined;
}
