import type { ClassElement, ClassLikeDeclaration, Node } from 'typescript/ast';
import { isClassDeclaration, isClassExpression, isPrivateIdentifier } from 'typescript/ast/is';
import { declaredNameOf } from '../syntax/declared-name.js';

export function enclosingClasses(node: Node): ClassLikeDeclaration[] {
  const out: ClassLikeDeclaration[] = [];
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (isClassDeclaration(at) || isClassExpression(at)) out.push(at);
  }
  return out;
}

export function privateMemberOf(
  cls: ClassLikeDeclaration,
  written: string,
): ClassElement | undefined {
  return cls.members.find((m) => {
    const name = declaredNameOf(m);
    return name !== undefined && isPrivateIdentifier(name) && name.text === written;
  });
}

export function privateOwner(
  node: Node,
  written: string,
): { cls: ClassLikeDeclaration; member: ClassElement } | undefined {
  for (const cls of enclosingClasses(node)) {
    const member = privateMemberOf(cls, written);
    if (member !== undefined) return { cls, member };
  }
  return undefined;
}
