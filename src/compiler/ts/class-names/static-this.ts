import { SyntaxKind } from 'typescript/ast';
import type {
  AccessorDeclaration,
  ClassDeclaration,
  ClassElement,
  Expression,
  MethodDeclaration,
  Node,
  ParameterDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isClassDeclaration,
  isClassLikeDeclaration,
  isClassStaticBlockDeclaration,
  isConstructSignatureDeclaration,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isMethodDeclaration,
  isNewExpression,
  isParenthesizedExpression,
  isPropertyDeclaration,
  isSetAccessorDeclaration,
  isTypeLiteralNode,
  isTypeReferenceNode,
} from 'typescript/ast/is';
import { isStaticMember } from './member-modifiers.js';

export function staticThisMember(node: Node): ClassElement | undefined {
  for (let at: Node | undefined = node.parent; at !== undefined; at = at.parent) {
    if (isArrowFunction(at)) continue;
    if (
      isMethodDeclaration(at) ||
      isGetAccessorDeclaration(at) ||
      isSetAccessorDeclaration(at) ||
      isPropertyDeclaration(at) ||
      isClassStaticBlockDeclaration(at)
    ) {
      return isClassStaticBlockDeclaration(at) || isStaticMember(at) ? at : undefined;
    }
    if (isFunctionLike(at) || isClassLikeDeclaration(at)) return undefined;
  }
  return undefined;
}

export function staticThisClass(node: Node): ClassDeclaration | undefined {
  const owner = staticThisMember(node)?.parent;
  return owner !== undefined && isClassDeclaration(owner) ? owner : undefined;
}

export function callerClassForm(
  method: MethodDeclaration | AccessorDeclaration,
): { readonly thisParam: ParameterDeclaration; readonly typeParam: string } | undefined {
  const first = method.parameters[0];
  if (first === undefined || !isIdentifier(first.name) || first.name.text !== 'this') {
    return undefined;
  }
  const t = first.type;
  if (t === undefined || !isTypeLiteralNode(t)) return undefined;
  const ctor = t.members.find(isConstructSignatureDeclaration);
  const built = ctor?.type;
  if (built === undefined || !isTypeReferenceNode(built) || !isIdentifier(built.typeName)) {
    return undefined;
  }
  const name = built.typeName.text;
  const own = (method as MethodDeclaration).typeParameters?.some((p) => p.name.text === name);
  const ret = method.type;
  const returnsIt =
    ret !== undefined &&
    isTypeReferenceNode(ret) &&
    isIdentifier(ret.typeName) &&
    ret.typeName.text === name;
  return own === true && returnsIt ? { thisParam: first, typeParam: name } : undefined;
}

// Why: TypeScript lets `new this()` build whatever class the call names under the `this`
// parameter of 0020, an `abstract` one aside, which the call alone is refused for (TS2684);
// without it `this` is the class that declares the member, and a `new` of it is refused when
// that class is abstract (TS2511).
export function isCallerClassThis(node: Node): boolean {
  const member = staticThisMember(node);
  return (
    member !== undefined && isMethodDeclaration(member) && callerClassForm(member) !== undefined
  );
}

export function buildsCallerClass(member: Node): boolean {
  if (!isMethodDeclaration(member) || !isStaticMember(member) || member.body === undefined) {
    return false;
  }
  if (callerClassForm(member) === undefined) return false;
  let builds = false;
  const walk = (n: Node): void => {
    if (builds) return;
    if (isNewExpression(n)) {
      let target: Expression = n.expression;
      while (isParenthesizedExpression(target)) target = target.expression;
      if (target.kind === SyntaxKind.ThisKeyword) {
        builds = true;
        return;
      }
    }
    if ((isFunctionLike(n) && !isArrowFunction(n)) || isClassLikeDeclaration(n)) return;
    n.forEachChild(walk);
  };
  member.body.forEachChild(walk);
  return builds;
}
