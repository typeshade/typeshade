import ts from 'typescript';
import type { LoweringScope } from '../context.js';
import { declarationOf } from '../lower/closures.js';

type Named = ts.VariableDeclaration | ts.ParameterDeclaration;

const names = (id: ts.Identifier): boolean => {
  const parent = id.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === id;
  if (ts.isPropertyAssignment(parent)) return parent.initializer === id;
  if (ts.isPropertyDeclaration(parent)) return parent.name !== id;
  return !ts.isTypeReferenceNode(parent);
};

const functionOf = (decl: ts.Node | undefined): ts.FunctionLikeDeclaration | undefined => {
  if (decl === undefined) return undefined;
  if (ts.isFunctionDeclaration(decl)) return decl;
  if (!ts.isVariableDeclaration(decl) || (decl.parent.flags & ts.NodeFlags.Const) === 0)
    return undefined;
  const value = decl.initializer;
  return value !== undefined && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))
    ? value
    : undefined;
};

function memberOf(holder: ts.Node | undefined, name: string): ts.Node | undefined {
  if (holder === undefined) return undefined;
  if (ts.isClassDeclaration(holder))
    return holder.members.find(
      (m) =>
        ts.isMethodDeclaration(m) &&
        ts.isIdentifier(m.name) &&
        m.name.text === name &&
        ts.getModifiers(m)?.some((k) => k.kind === ts.SyntaxKind.StaticKeyword) === true,
    );
  if (!ts.isModuleDeclaration(holder) || holder.body === undefined) return undefined;
  const blocks = (holder.parent as ts.SourceFile | ts.ModuleBlock).statements.filter(
    (st) => ts.isModuleDeclaration(st) && st.name.text === holder.name.text,
  );
  if (blocks.length > 1) return undefined;
  if (!ts.isModuleBlock(holder.body)) return undefined;
  for (const st of holder.body.statements) {
    if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
    if (!ts.isVariableStatement(st)) continue;
    const hit = st.declarationList.declarations.find(
      (d) => ts.isIdentifier(d.name) && d.name.text === name,
    );
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function everyNode(root: ts.Node, test: (node: ts.Node) => boolean): boolean {
  return test(root) && ts.forEachChild(root, (child) => !everyNode(child, test)) !== true;
}

function methodsNamed(name: string, sourceFile: ts.SourceFile): ts.MethodDeclaration[] {
  const found: ts.MethodDeclaration[] = [];
  everyNode(sourceFile, (node) => {
    if (ts.isMethodDeclaration(node) && textOf(node.name) === name) found.push(node);
    return true;
  });
  return found;
}

const textOf = (name: ts.PropertyName): string | undefined =>
  ts.isIdentifier(name) || ts.isPrivateIdentifier(name) ? name.text : undefined;

const namesClass = (type: ts.TypeNode | undefined): boolean => {
  if (type === undefined || !ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName))
    return false;
  const { typeName } = type;
  const found = declarationOf(typeName);
  if (found !== undefined) return ts.isClassDeclaration(found);
  return type
    .getSourceFile()
    .statements.some((st) => ts.isInterfaceDeclaration(st) && st.name.text === typeName.text);
};

const nameOf = (made: ts.Identifier | ts.PropertyAccessExpression): string =>
  ts.isIdentifier(made) ? made.text : made.name.text;

function makesClass(value: ts.Expression): boolean {
  if (!ts.isNewExpression(value)) return false;
  const made = value.expression;
  const found = ts.isIdentifier(made) ? declarationOf(made) : undefined;
  if (found !== undefined) return ts.isClassDeclaration(found);
  const name = ts.isIdentifier(made) || ts.isPropertyAccessExpression(made) ? nameOf(made) : '';
  return !everyNode(
    value.getSourceFile(),
    (node) => !ts.isClassDeclaration(node) || node.name?.text !== name,
  );
}

function isObject(receiver: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(receiver)) return isObject(receiver.expression);
  if (receiver.kind === ts.SyntaxKind.ThisKeyword || makesClass(receiver)) return true;
  if (!ts.isIdentifier(receiver)) return false;
  const found = declarationOf(receiver);
  if (found === undefined || !(ts.isVariableDeclaration(found) || ts.isParameter(found)))
    return false;
  if (found.type !== undefined) return namesClass(found.type);
  return found.initializer !== undefined && makesClass(found.initializer);
}

function calleesOf(called: ts.Expression): readonly ts.FunctionLikeDeclaration[] {
  if (ts.isIdentifier(called)) {
    const callee = functionOf(declarationOf(called));
    return callee === undefined ? [] : [callee];
  }
  if (!ts.isPropertyAccessExpression(called)) return [];
  const holder = ts.isIdentifier(called.expression) ? declarationOf(called.expression) : undefined;
  if (holder === undefined || !(ts.isClassDeclaration(holder) || ts.isModuleDeclaration(holder)))
    return isHeldFunction(called) || !isObject(called.expression)
      ? []
      : methodsNamed(called.name.text, called.getSourceFile()).filter((m) => m.body !== undefined);
  const member = memberOf(holder, called.name.text);
  const callee =
    member !== undefined && ts.isMethodDeclaration(member) ? member : functionOf(member);
  return callee === undefined ? [] : [callee];
}

const holdsValue = (node: ts.Node): node is ts.NamedDeclaration =>
  ts.isPropertyDeclaration(node) ||
  ts.isPropertyAssignment(node) ||
  ts.isShorthandPropertyAssignment(node) ||
  ts.isGetAccessor(node) ||
  (ts.isParameter(node) &&
    ts.isIdentifier(node.name) &&
    ts.isParameterPropertyDeclaration(node, node.parent));

const isHeldFunction = (called: ts.PropertyAccessExpression): boolean =>
  !everyNode(
    called.getSourceFile(),
    (node) => !holdsValue(node) || textOf(node.name as ts.PropertyName) !== called.name.text,
  );

function parametersOf(
  call: ts.CallExpression,
  arg: ts.Node,
): readonly ts.ParameterDeclaration[] | undefined {
  const at = call.arguments.findIndex((a) => a === arg);
  const params = calleesOf(call.expression).map((callee) =>
    callee.body === undefined ? undefined : callee.parameters[at],
  );
  return params.length > 0 && params.every((p) => p !== undefined && p.dotDotDotToken === undefined)
    ? (params as readonly ts.ParameterDeclaration[])
    : undefined;
}

function everyResultReadsField(
  from: ts.Node,
  cls: string,
  scope: LoweringScope,
  seen: Set<ts.Node>,
): boolean {
  let at = from;
  while (!ts.isFunctionLike(at) && !ts.isSourceFile(at)) at = at.parent;
  if (!ts.isFunctionDeclaration(at) || at.name === undefined) return false;
  if (seen.has(at)) return true;
  seen.add(at);
  const { name } = at;
  return everyNode(at.getSourceFile(), (node) => {
    if (!ts.isIdentifier(node) || node === name || node.text !== name.text) return true;
    if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) return false;
    const found = declarationOf(node);
    if (found !== at)
      return found !== undefined && (ts.isVariableDeclaration(found) || ts.isParameter(found));
    return (
      ts.isCallExpression(node.parent) &&
      node.parent.expression === node &&
      onlyReadsFields(node.parent, cls, scope, seen)
    );
  });
}

const isPlainWrite = (node: ts.Node): node is ts.BinaryExpression =>
  ts.isBinaryExpression(node) &&
  node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
  ts.isExpressionStatement(node.parent);

function everyUseReadsField(
  decl: Named,
  cls: string,
  scope: LoweringScope,
  seen: Set<ts.Node>,
): boolean {
  if (seen.has(decl)) return true;
  seen.add(decl);
  const { name } = decl;
  if (!ts.isIdentifier(name)) return false;
  const visit = (node: ts.Node): boolean => {
    if (ts.isIdentifier(node) && node !== name && node.text === name.text && names(node)) {
      const found = declarationOf(node);
      if (found === undefined || (found === decl && !onlyReadsFields(node, cls, scope, seen)))
        return false;
    }
    return ts.forEachChild(node, (child) => !visit(child)) !== true;
  };
  let around: ts.Node = decl;
  while (!ts.isFunctionLike(around) && !ts.isSourceFile(around)) around = around.parent;
  return visit(around);
}

export function onlyReadsFields(
  node: ts.Node,
  cls: string,
  scope: LoweringScope,
  seen = new Set<ts.Node>(),
): boolean {
  let at = node;
  while (ts.isParenthesizedExpression(at.parent) || ts.isAssertionExpression(at.parent))
    at = at.parent;
  const { parent } = at;
  if (ts.isConditionalExpression(parent) && parent.condition !== at)
    return onlyReadsFields(parent, cls, scope, seen);
  if (isPlainWrite(parent)) {
    if (parent.left === at) return true;
    const target = ts.isIdentifier(parent.left) ? declarationOf(parent.left) : undefined;
    return (
      target !== undefined &&
      (ts.isVariableDeclaration(target) || ts.isParameter(target)) &&
      everyUseReadsField(target, cls, scope, seen)
    );
  }
  if (ts.isPropertyAccessExpression(parent))
    return parent.expression === at && scope.fieldType(cls, parent.name.text) !== undefined;
  if (ts.isVariableDeclaration(parent) && parent.initializer === at)
    return everyUseReadsField(parent, cls, scope, seen);
  if (ts.isReturnStatement(parent)) return everyResultReadsField(parent, cls, scope, seen);
  if (!ts.isCallExpression(parent)) return false;
  const params = parametersOf(parent, at);
  return params?.every((param) => everyUseReadsField(param, cls, scope, seen)) === true;
}
