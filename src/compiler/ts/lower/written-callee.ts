import { SyntaxKind } from 'typescript/ast';
import type {
  CallExpression,
  ClassDeclaration,
  ClassLikeDeclaration,
  ConstructorDeclaration,
  Expression,
  InterfaceDeclaration,
  MethodDeclaration,
  NewExpression,
  NodeArray,
  ParameterDeclaration,
  SignatureDeclaration,
  TypeLiteralNode,
  TypeNode,
} from 'typescript/ast';
import {
  isClassDeclaration,
  isConstructorDeclaration,
  isFunctionTypeNode,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isMethodSignatureDeclaration,
  isNewExpression,
  isObjectLiteralExpression,
  isPropertyAccessExpression,
  isPropertySignatureDeclaration,
  isTypeLiteralNode,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { calleeAt, heldCalleeAt } from '../abstract-const/callee-at.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { fileFunctionNamed, namespaceMemberCallee } from '../file-function.js';
import { heritageTarget } from '../syntax/heritage-target.js';
import { identifierNameOf } from '../syntax/declared-name.js';
import { declaredNamed } from './written-members.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { classAround, shapeOfPlace, typeArgumentsOf, type TypeArguments } from './written-shape.js';

export interface WrittenCallee {
  readonly name: string;
  readonly parameters: readonly ParameterDeclaration[];
  readonly typeArguments: TypeArguments;
}

function constructorOf(c: ClassLikeDeclaration): ConstructorDeclaration | undefined {
  const own = c.members.find(isConstructorDeclaration);
  if (own !== undefined) return own;
  const base = baseOf(c);
  return base === undefined ? undefined : constructorOf(base);
}

function baseOf(c: ClassLikeDeclaration): ClassDeclaration | undefined {
  const base = c.heritageClauses?.find((h) => h.token === SyntaxKind.ExtendsKeyword)?.types[0];
  const target = base === undefined ? undefined : heritageTarget(base);
  if (target === undefined || !isIdentifier(target)) return undefined;
  const d = declaredNamed(target.text, c);
  return d !== undefined && isClassDeclaration(d) && d !== c ? d : undefined;
}

function methodOf(c: ClassLikeDeclaration, name: string): MethodDeclaration | undefined {
  const own = c.members.find(
    (m): m is MethodDeclaration =>
      isMethodDeclaration(m) && isIdentifier(m.name) && m.name.text === name,
  );
  if (own !== undefined) return own;
  const base = baseOf(c);
  return base === undefined ? undefined : methodOf(base, name);
}

function typeNamed(receiver: Expression): ReturnType<typeof declaredNamed> {
  if (receiver.kind === SyntaxKind.ThisKeyword) return undefined;
  if (receiver.kind === SyntaxKind.SuperKeyword) return undefined;
  const shape = shapeOfPlace(receiver);
  const lowered = loweredTypeOf(receiver.getSourceFile(), receiver);
  const name =
    shape?.kind === 'struct'
      ? shape.name
      : lowered?.kind === 'struct'
        ? lowered.name
        : isIdentifier(receiver) && declarationOf(receiver.text, receiver) === undefined
          ? receiver.text
          : undefined;
  return name === undefined ? undefined : declaredNamed(name, receiver);
}

function classOfReceiver(receiver: Expression): ClassLikeDeclaration | undefined {
  if (receiver.kind === SyntaxKind.ThisKeyword) return classAround(receiver);
  if (receiver.kind === SyntaxKind.SuperKeyword) {
    const c = classAround(receiver);
    return c === undefined ? undefined : baseOf(c);
  }
  const d = typeNamed(receiver);
  return d !== undefined && isClassDeclaration(d) ? d : undefined;
}

function signatureOf(
  holder: InterfaceDeclaration | TypeLiteralNode,
  name: string,
  depth = 0,
): SignatureDeclaration | undefined {
  for (const m of holder.members) {
    if (identifierNameOf(m) !== name) continue;
    if (isMethodSignatureDeclaration(m)) return m;
    if (isPropertySignatureDeclaration(m) && m.type !== undefined && isFunctionTypeNode(m.type)) {
      return m.type;
    }
  }
  if (depth > 16 || isTypeLiteralNode(holder)) return undefined;
  for (const base of holder.heritageClauses?.flatMap((h) => [...h.types]) ?? []) {
    const target = heritageTarget(base);
    if (!isIdentifier(target)) continue;
    const d = declaredNamed(target.text, holder);
    const found =
      d !== undefined && isInterfaceDeclaration(d) ? signatureOf(d, name, depth + 1) : undefined;
    if (found !== undefined) return found;
  }
  return undefined;
}

function interfaceMethod(receiver: Expression, name: string): SignatureDeclaration | undefined {
  const d = typeNamed(receiver);
  if (d === undefined || isClassDeclaration(d)) return undefined;
  if (isInterfaceDeclaration(d)) return signatureOf(d, name);
  return isTypeLiteralNode(d.type) ? signatureOf(d.type, name) : undefined;
}

function literalMethod(receiver: Expression, name: string): SignatureDeclaration | undefined {
  if (!isIdentifier(receiver)) return undefined;
  const d = declarationOf(receiver.text, receiver);
  if (d === undefined || !isVariableDeclaration(d) || d.type !== undefined) return undefined;
  const literal = d.initializer;
  if (literal === undefined || !isObjectLiteralExpression(literal)) return undefined;
  return literal.properties.find(
    (p): p is MethodDeclaration =>
      isMethodDeclaration(p) && isIdentifier(p.name) && p.name.text === name,
  );
}

function ofSignature(
  name: string,
  f: SignatureDeclaration,
  given: NodeArray<TypeNode> | undefined,
): WrittenCallee {
  return {
    name,
    parameters: f.parameters,
    typeArguments: typeArgumentsOf(f.typeParameters, given),
  };
}

export function calleeOf(node: CallExpression | NewExpression): WrittenCallee | undefined {
  const callee = node.expression;
  if (isNewExpression(node) || callee.kind === SyntaxKind.SuperKeyword) {
    let c: ClassLikeDeclaration | undefined;
    if (callee.kind === SyntaxKind.SuperKeyword) c = classOfReceiver(callee);
    else if (isIdentifier(callee)) {
      const d = declaredNamed(callee.text, callee);
      c = d !== undefined && isClassDeclaration(d) ? d : undefined;
    }
    const made = c === undefined ? undefined : constructorOf(c);
    return made === undefined
      ? undefined
      : {
          name: c!.name?.text ?? 'constructor',
          parameters: made.parameters,
          typeArguments: typeArgumentsOf(c!.typeParameters, node.typeArguments),
        };
  }
  if (isIdentifier(callee)) {
    const f = calleeAt(callee.text, callee) ?? heldCalleeAt(callee.text, callee);
    if (f !== undefined) return ofSignature(callee.text, f, node.typeArguments);
    const held = declarationOf(callee.text, callee);
    return held?.type !== undefined && isFunctionTypeNode(held.type)
      ? ofSignature(callee.text, held.type, node.typeArguments)
      : undefined;
  }
  if (!isPropertyAccessExpression(callee)) return undefined;
  const c = classOfReceiver(callee.expression);
  const m =
    c === undefined
      ? (fileFunctionNamed(callee) ??
        namespaceMemberCallee(callee) ??
        interfaceMethod(callee.expression, callee.name.text) ??
        literalMethod(callee.expression, callee.name.text))
      : methodOf(c, callee.name.text);
  return m === undefined ? undefined : ofSignature(callee.name.text, m, node.typeArguments);
}
