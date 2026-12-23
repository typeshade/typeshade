import type {
  BinaryExpression,
  CallExpression,
  Expression,
  FunctionLikeDeclaration,
  GetAccessorDeclaration,
  Identifier,
  MethodDeclaration,
  ModuleBlock,
  Node,
  ParameterDeclaration,
  PropertyAccessExpression,
  PropertyAssignment,
  PropertyDeclaration,
  PropertyName,
  ShorthandPropertyAssignment,
  SourceFile,
  TypeNode,
  VariableDeclaration,
} from 'typescript/ast';
import { NodeFlags, SyntaxKind } from 'typescript/ast';
import {
  isArrowFunction,
  isAssertionExpression,
  isBinaryExpression,
  isCallExpression,
  isClassDeclaration,
  isConditionalExpression,
  isExpressionStatement,
  isFunctionDeclaration,
  isFunctionExpression,
  isFunctionLike,
  isGetAccessorDeclaration,
  isIdentifier,
  isInterfaceDeclaration,
  isMethodDeclaration,
  isModuleBlock,
  isModuleDeclaration,
  isNewExpression,
  isParameterDeclaration,
  isParameterPropertyDeclaration,
  isParenthesizedExpression,
  isPrivateIdentifier,
  isPropertyAccessExpression,
  isPropertyAssignment,
  isPropertyDeclaration,
  isReturnStatement,
  isShorthandPropertyAssignment,
  isSourceFile,
  isTypeReferenceNode,
  isVariableDeclaration,
  isVariableStatement,
} from 'typescript/ast/is';
import type { LoweringScope } from '../context.js';
import { declarationOf } from '../lower/closures.js';

type Named = VariableDeclaration | ParameterDeclaration;

const names = (id: Identifier): boolean => {
  const parent = id.parent;
  if (isPropertyAccessExpression(parent)) return parent.expression === id;
  if (isPropertyAssignment(parent)) return parent.initializer === id;
  if (isPropertyDeclaration(parent)) return parent.name !== id;
  return !isTypeReferenceNode(parent);
};

const functionOf = (decl: Node | undefined): FunctionLikeDeclaration | undefined => {
  if (decl === undefined) return undefined;
  if (isFunctionDeclaration(decl)) return decl;
  if (!isVariableDeclaration(decl) || (decl.parent.flags & NodeFlags.Const) === 0) return undefined;
  const value = decl.initializer;
  return value !== undefined && (isArrowFunction(value) || isFunctionExpression(value))
    ? value
    : undefined;
};

function memberOf(holder: Node | undefined, name: string): Node | undefined {
  if (holder === undefined) return undefined;
  if (isClassDeclaration(holder))
    return holder.members.find(
      (m) =>
        isMethodDeclaration(m) &&
        isIdentifier(m.name) &&
        m.name.text === name &&
        m.modifiers?.some((k) => k.kind === SyntaxKind.StaticKeyword) === true,
    );
  if (!isModuleDeclaration(holder) || holder.body === undefined) return undefined;
  const blocks = (holder.parent as SourceFile | ModuleBlock).statements.filter(
    (st) => isModuleDeclaration(st) && st.name.text === holder.name.text,
  );
  if (blocks.length > 1) return undefined;
  if (!isModuleBlock(holder.body)) return undefined;
  for (const st of holder.body.statements) {
    if (isFunctionDeclaration(st) && st.name?.text === name) return st;
    if (!isVariableStatement(st)) continue;
    const hit = st.declarationList.declarations.find(
      (d) => isIdentifier(d.name) && d.name.text === name,
    );
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function everyNode(root: Node, test: (node: Node) => boolean): boolean {
  return test(root) && root.forEachChild((child) => !everyNode(child, test)) !== true;
}

function methodsNamed(name: string, sourceFile: SourceFile): MethodDeclaration[] {
  const found: MethodDeclaration[] = [];
  everyNode(sourceFile, (node) => {
    if (isMethodDeclaration(node) && textOf(node.name) === name) found.push(node);
    return true;
  });
  return found;
}

const textOf = (name: PropertyName): string | undefined =>
  isIdentifier(name) || isPrivateIdentifier(name) ? name.text : undefined;

const namesClass = (type: TypeNode | undefined): boolean => {
  if (type === undefined || !isTypeReferenceNode(type) || !isIdentifier(type.typeName))
    return false;
  const { typeName } = type;
  const found = declarationOf(typeName);
  if (found !== undefined) return isClassDeclaration(found);
  return type
    .getSourceFile()
    .statements.some((st) => isInterfaceDeclaration(st) && st.name.text === typeName.text);
};

const nameOf = (made: Identifier | PropertyAccessExpression): string =>
  isIdentifier(made) ? made.text : made.name.text;

function makesClass(value: Expression): boolean {
  if (!isNewExpression(value)) return false;
  const made = value.expression;
  const found = isIdentifier(made) ? declarationOf(made) : undefined;
  if (found !== undefined) return isClassDeclaration(found);
  const name = isIdentifier(made) || isPropertyAccessExpression(made) ? nameOf(made) : '';
  return !everyNode(
    value.getSourceFile(),
    (node) => !isClassDeclaration(node) || node.name?.text !== name,
  );
}

function isObject(receiver: Expression): boolean {
  if (isParenthesizedExpression(receiver)) return isObject(receiver.expression);
  if (receiver.kind === SyntaxKind.ThisKeyword || makesClass(receiver)) return true;
  if (!isIdentifier(receiver)) return false;
  const found = declarationOf(receiver);
  if (found === undefined || !(isVariableDeclaration(found) || isParameterDeclaration(found)))
    return false;
  if (found.type !== undefined) return namesClass(found.type);
  return found.initializer !== undefined && makesClass(found.initializer);
}

function calleesOf(called: Expression): readonly FunctionLikeDeclaration[] {
  if (isIdentifier(called)) {
    const callee = functionOf(declarationOf(called));
    return callee === undefined ? [] : [callee];
  }
  if (!isPropertyAccessExpression(called)) return [];
  const holder = isIdentifier(called.expression) ? declarationOf(called.expression) : undefined;
  if (holder === undefined || !(isClassDeclaration(holder) || isModuleDeclaration(holder)))
    return isHeldFunction(called) || !isObject(called.expression)
      ? []
      : methodsNamed(called.name.text, called.getSourceFile()).filter((m) => m.body !== undefined);
  const member = memberOf(holder, called.name.text);
  const callee = member !== undefined && isMethodDeclaration(member) ? member : functionOf(member);
  return callee === undefined ? [] : [callee];
}

type ValueHolder =
  | PropertyDeclaration
  | PropertyAssignment
  | ShorthandPropertyAssignment
  | GetAccessorDeclaration
  | ParameterDeclaration;

const holdsValue = (node: Node): node is ValueHolder =>
  isPropertyDeclaration(node) ||
  isPropertyAssignment(node) ||
  isShorthandPropertyAssignment(node) ||
  isGetAccessorDeclaration(node) ||
  (isParameterDeclaration(node) &&
    isIdentifier(node.name) &&
    isParameterPropertyDeclaration(node, node.parent));

const isHeldFunction = (called: PropertyAccessExpression): boolean =>
  !everyNode(
    called.getSourceFile(),
    (node) => !holdsValue(node) || textOf(node.name as PropertyName) !== called.name.text,
  );

function parametersOf(
  call: CallExpression,
  arg: Node,
): readonly ParameterDeclaration[] | undefined {
  const at = call.arguments.findIndex((a) => a === arg);
  const params = calleesOf(call.expression).map((callee) =>
    callee.body === undefined ? undefined : callee.parameters[at],
  );
  return params.length > 0 && params.every((p) => p !== undefined && p.dotDotDotToken === undefined)
    ? (params as readonly ParameterDeclaration[])
    : undefined;
}

function everyResultReadsField(
  from: Node,
  cls: string,
  scope: LoweringScope,
  seen: Set<Node>,
): boolean {
  let at = from;
  while (!isFunctionLike(at) && !isSourceFile(at)) at = at.parent;
  if (!isFunctionDeclaration(at) || at.name === undefined) return false;
  if (seen.has(at)) return true;
  seen.add(at);
  const { name } = at;
  return everyNode(at.getSourceFile(), (node) => {
    if (!isIdentifier(node) || node === name || node.text !== name.text) return true;
    if (isPropertyAccessExpression(node.parent) && node.parent.name === node) return false;
    const found = declarationOf(node);
    if (found !== at)
      return found !== undefined && (isVariableDeclaration(found) || isParameterDeclaration(found));
    return (
      isCallExpression(node.parent) &&
      node.parent.expression === node &&
      onlyReadsFields(node.parent, cls, scope, seen)
    );
  });
}

const isPlainWrite = (node: Node): node is BinaryExpression =>
  isBinaryExpression(node) &&
  node.operatorToken.kind === SyntaxKind.EqualsToken &&
  isExpressionStatement(node.parent);

function everyUseReadsField(
  decl: Named,
  cls: string,
  scope: LoweringScope,
  seen: Set<Node>,
): boolean {
  if (seen.has(decl)) return true;
  seen.add(decl);
  const { name } = decl;
  if (!isIdentifier(name)) return false;
  const visit = (node: Node): boolean => {
    if (isIdentifier(node) && node !== name && node.text === name.text && names(node)) {
      const found = declarationOf(node);
      if (found === undefined || (found === decl && !onlyReadsFields(node, cls, scope, seen)))
        return false;
    }
    return node.forEachChild((child) => !visit(child)) !== true;
  };
  let around: Node = decl;
  while (!isFunctionLike(around) && !isSourceFile(around)) around = around.parent;
  return visit(around);
}

export function onlyReadsFields(
  node: Node,
  cls: string,
  scope: LoweringScope,
  seen = new Set<Node>(),
): boolean {
  let at = node;
  while (isParenthesizedExpression(at.parent) || isAssertionExpression(at.parent)) at = at.parent;
  const { parent } = at;
  if (isConditionalExpression(parent) && parent.condition !== at)
    return onlyReadsFields(parent, cls, scope, seen);
  if (isPlainWrite(parent)) {
    if (parent.left === at) return true;
    const target = isIdentifier(parent.left) ? declarationOf(parent.left) : undefined;
    return (
      target !== undefined &&
      (isVariableDeclaration(target) || isParameterDeclaration(target)) &&
      everyUseReadsField(target, cls, scope, seen)
    );
  }
  if (isPropertyAccessExpression(parent))
    return parent.expression === at && scope.fieldType(cls, parent.name.text) !== undefined;
  if (isVariableDeclaration(parent) && parent.initializer === at)
    return everyUseReadsField(parent, cls, scope, seen);
  if (isReturnStatement(parent)) return everyResultReadsField(parent, cls, scope, seen);
  if (!isCallExpression(parent)) return false;
  const params = parametersOf(parent, at);
  return params?.every((param) => everyUseReadsField(param, cls, scope, seen)) === true;
}
