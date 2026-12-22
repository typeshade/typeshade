import ts from 'typescript';
import { calleeAt } from '../abstract-const/callee-at.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { declaredNamed } from './written-members.js';
import { classAround, shapeOfPlace, type TypeArguments } from './written-shape.js';

export interface WrittenCallee {
  readonly name: string;
  readonly parameters: readonly ts.ParameterDeclaration[];
  readonly typeArguments: TypeArguments;
}

function constructorOf(c: ts.ClassLikeDeclaration): ts.ConstructorDeclaration | undefined {
  const own = c.members.find(ts.isConstructorDeclaration);
  if (own !== undefined) return own;
  const base = baseOf(c);
  return base === undefined ? undefined : constructorOf(base);
}

function baseOf(c: ts.ClassLikeDeclaration): ts.ClassDeclaration | undefined {
  const base = c.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
  if (base === undefined || !ts.isIdentifier(base.expression)) return undefined;
  const d = declaredNamed(base.expression.text, c);
  return d !== undefined && ts.isClassDeclaration(d) && d !== c ? d : undefined;
}

function methodOf(c: ts.ClassLikeDeclaration, name: string): ts.MethodDeclaration | undefined {
  const own = c.members.find(
    (m): m is ts.MethodDeclaration =>
      ts.isMethodDeclaration(m) && ts.isIdentifier(m.name) && m.name.text === name,
  );
  if (own !== undefined) return own;
  const base = baseOf(c);
  return base === undefined ? undefined : methodOf(base, name);
}

function classOfReceiver(receiver: ts.Expression): ts.ClassLikeDeclaration | undefined {
  if (receiver.kind === ts.SyntaxKind.ThisKeyword) return classAround(receiver);
  if (receiver.kind === ts.SyntaxKind.SuperKeyword) {
    const c = classAround(receiver);
    return c === undefined ? undefined : baseOf(c);
  }
  const shape = shapeOfPlace(receiver);
  const name =
    shape?.kind === 'struct'
      ? shape.name
      : ts.isIdentifier(receiver) && declarationOf(receiver.text, receiver) === undefined
        ? receiver.text
        : undefined;
  const d = name === undefined ? undefined : declaredNamed(name, receiver);
  return d !== undefined && ts.isClassDeclaration(d) ? d : undefined;
}

function typeArgumentsOf(
  declared: ts.NodeArray<ts.TypeParameterDeclaration> | undefined,
  given: ts.NodeArray<ts.TypeNode> | undefined,
): TypeArguments {
  const out = new Map<string, ts.TypeNode>();
  declared?.forEach((p, i) => {
    const t = given?.[i];
    if (t !== undefined) out.set(p.name.text, t);
  });
  return out;
}

function ofSignature(
  name: string,
  f: ts.SignatureDeclaration,
  given: ts.NodeArray<ts.TypeNode> | undefined,
): WrittenCallee {
  return {
    name,
    parameters: f.parameters,
    typeArguments: typeArgumentsOf(f.typeParameters, given),
  };
}

export function calleeOf(node: ts.CallExpression | ts.NewExpression): WrittenCallee | undefined {
  const callee = node.expression;
  if (ts.isNewExpression(node) || callee.kind === ts.SyntaxKind.SuperKeyword) {
    let c: ts.ClassLikeDeclaration | undefined;
    if (callee.kind === ts.SyntaxKind.SuperKeyword) c = classOfReceiver(callee);
    else if (ts.isIdentifier(callee)) {
      const d = declaredNamed(callee.text, callee);
      c = d !== undefined && ts.isClassDeclaration(d) ? d : undefined;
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
  if (ts.isIdentifier(callee)) {
    const f = calleeAt(callee.text, callee);
    if (f !== undefined) return ofSignature(callee.text, f, node.typeArguments);
    const held = declarationOf(callee.text, callee);
    return held?.type !== undefined && ts.isFunctionTypeNode(held.type)
      ? ofSignature(callee.text, held.type, node.typeArguments)
      : undefined;
  }
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const c = classOfReceiver(callee.expression);
  const m = c === undefined ? undefined : methodOf(c, callee.name.text);
  return m === undefined ? undefined : ofSignature(callee.name.text, m, node.typeArguments);
}
