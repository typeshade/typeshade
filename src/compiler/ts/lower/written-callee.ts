import ts from 'typescript';
import { calleeAt, heldCalleeAt } from '../abstract-const/callee-at.js';
import { declarationOf } from '../abstract-const/declaration-of.js';
import { declaredNamed } from './written-members.js';
import { loweredTypeOf } from '../symbols/lowered-expressions.js';
import { classAround, shapeOfPlace, typeArgumentsOf, type TypeArguments } from './written-shape.js';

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

function typeNamed(receiver: ts.Expression): ReturnType<typeof declaredNamed> {
  if (receiver.kind === ts.SyntaxKind.ThisKeyword) return undefined;
  if (receiver.kind === ts.SyntaxKind.SuperKeyword) return undefined;
  const shape = shapeOfPlace(receiver);
  const lowered = loweredTypeOf(receiver.getSourceFile(), receiver);
  const name =
    shape?.kind === 'struct'
      ? shape.name
      : lowered?.kind === 'struct'
        ? lowered.name
        : ts.isIdentifier(receiver) && declarationOf(receiver.text, receiver) === undefined
          ? receiver.text
          : undefined;
  return name === undefined ? undefined : declaredNamed(name, receiver);
}

function classOfReceiver(receiver: ts.Expression): ts.ClassLikeDeclaration | undefined {
  if (receiver.kind === ts.SyntaxKind.ThisKeyword) return classAround(receiver);
  if (receiver.kind === ts.SyntaxKind.SuperKeyword) {
    const c = classAround(receiver);
    return c === undefined ? undefined : baseOf(c);
  }
  const d = typeNamed(receiver);
  return d !== undefined && ts.isClassDeclaration(d) ? d : undefined;
}

function signatureOf(
  holder: ts.InterfaceDeclaration | ts.TypeLiteralNode,
  name: string,
  depth = 0,
): ts.SignatureDeclaration | undefined {
  for (const m of holder.members) {
    if (m.name === undefined || !ts.isIdentifier(m.name) || m.name.text !== name) continue;
    if (ts.isMethodSignature(m)) return m;
    if (ts.isPropertySignature(m) && m.type !== undefined && ts.isFunctionTypeNode(m.type)) {
      return m.type;
    }
  }
  if (depth > 16 || ts.isTypeLiteralNode(holder)) return undefined;
  for (const base of holder.heritageClauses?.flatMap((h) => [...h.types]) ?? []) {
    if (!ts.isIdentifier(base.expression)) continue;
    const d = declaredNamed(base.expression.text, holder);
    const found =
      d !== undefined && ts.isInterfaceDeclaration(d) ? signatureOf(d, name, depth + 1) : undefined;
    if (found !== undefined) return found;
  }
  return undefined;
}

function interfaceMethod(
  receiver: ts.Expression,
  name: string,
): ts.SignatureDeclaration | undefined {
  const d = typeNamed(receiver);
  if (d === undefined || ts.isClassDeclaration(d)) return undefined;
  if (ts.isInterfaceDeclaration(d)) return signatureOf(d, name);
  return ts.isTypeLiteralNode(d.type) ? signatureOf(d.type, name) : undefined;
}

function literalMethod(receiver: ts.Expression, name: string): ts.SignatureDeclaration | undefined {
  if (!ts.isIdentifier(receiver)) return undefined;
  const d = declarationOf(receiver.text, receiver);
  if (d === undefined || !ts.isVariableDeclaration(d) || d.type !== undefined) return undefined;
  const literal = d.initializer;
  if (literal === undefined || !ts.isObjectLiteralExpression(literal)) return undefined;
  return literal.properties.find(
    (p): p is ts.MethodDeclaration =>
      ts.isMethodDeclaration(p) && ts.isIdentifier(p.name) && p.name.text === name,
  );
}

function namesOf(e: ts.Expression): string[] | undefined {
  if (ts.isIdentifier(e)) return [e.text];
  if (!ts.isPropertyAccessExpression(e)) return undefined;
  const outer = namesOf(e.expression);
  return outer === undefined ? undefined : [...outer, e.name.text];
}

function inNamespaces(
  statements: readonly ts.Statement[],
  path: readonly string[],
  name: string,
): ts.FunctionDeclaration | undefined {
  const [head, ...rest] = path;
  for (const s of statements) {
    if (head === undefined) {
      if (ts.isFunctionDeclaration(s) && s.name?.text === name) return s;
      continue;
    }
    if (!ts.isModuleDeclaration(s) || s.name.text !== head || s.body === undefined) continue;
    const inner = ts.isModuleBlock(s.body)
      ? s.body.statements
      : ts.isModuleDeclaration(s.body)
        ? [s.body]
        : [];
    const found = inNamespaces(inner, rest, name);
    if (found !== undefined) return found;
  }
  return undefined;
}

function namespaceFunction(
  callee: ts.PropertyAccessExpression,
): ts.FunctionDeclaration | undefined {
  const path = namesOf(callee.expression);
  if (path === undefined || declarationOf(path[0]!, callee) !== undefined) return undefined;
  for (let n: ts.Node | undefined = callee; n !== undefined; n = n.parent) {
    if (!ts.isBlock(n) && !ts.isSourceFile(n) && !ts.isModuleBlock(n)) continue;
    const found = inNamespaces(n.statements, path, callee.name.text);
    if (found !== undefined) return found;
  }
  return undefined;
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
    const f = calleeAt(callee.text, callee) ?? heldCalleeAt(callee.text, callee);
    if (f !== undefined) return ofSignature(callee.text, f, node.typeArguments);
    const held = declarationOf(callee.text, callee);
    return held?.type !== undefined && ts.isFunctionTypeNode(held.type)
      ? ofSignature(callee.text, held.type, node.typeArguments)
      : undefined;
  }
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const c = classOfReceiver(callee.expression);
  const m =
    c === undefined
      ? (namespaceFunction(callee) ??
        interfaceMethod(callee.expression, callee.name.text) ??
        literalMethod(callee.expression, callee.name.text))
      : methodOf(c, callee.name.text);
  return m === undefined ? undefined : ofSignature(callee.name.text, m, node.typeArguments);
}
