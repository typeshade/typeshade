import ts from 'typescript';
import type { LoweringScope } from '../context.js';
import { declarationOf } from '../lower/closures.js';

type Named = ts.VariableDeclaration | ts.ParameterDeclaration;

const names = (id: ts.Identifier): boolean => {
  const parent = id.parent;
  if (ts.isPropertyAccessExpression(parent)) return parent.expression === id;
  if (ts.isPropertyAssignment(parent)) return parent.initializer === id;
  return !(ts.isTypeReferenceNode(parent) || ts.isPropertyDeclaration(parent));
};

function parameterOf(call: ts.CallExpression, arg: ts.Node): ts.ParameterDeclaration | undefined {
  if (!ts.isIdentifier(call.expression)) return undefined;
  const callee = declarationOf(call.expression);
  if (callee === undefined || !ts.isFunctionDeclaration(callee) || callee.body === undefined)
    return undefined;
  const param = callee.parameters[call.arguments.findIndex((a) => a === arg)];
  return param?.dotDotDotToken === undefined ? param : undefined;
}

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
  if (ts.isPropertyAccessExpression(parent))
    return parent.expression === at && scope.fieldType(cls, parent.name.text) !== undefined;
  if (ts.isVariableDeclaration(parent) && parent.initializer === at)
    return everyUseReadsField(parent, cls, scope, seen);
  if (!ts.isCallExpression(parent)) return false;
  const param = parameterOf(parent, at);
  return param !== undefined && everyUseReadsField(param, cls, scope, seen);
}
