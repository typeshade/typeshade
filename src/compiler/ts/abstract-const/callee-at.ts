import ts from 'typescript';
import { valueDeclaredIn } from '../declared-name.js';
import { blockStatements } from '../scope-statements.js';
import { declaredAt } from './declaration-of.js';

export function calleeAt(
  name: string,
  at: ts.Node,
  before = at.pos,
): ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression | undefined {
  for (let scope = at.parent as ts.Node | undefined; scope !== undefined; scope = scope.parent) {
    for (const st of ts.isSourceFile(scope) ? scope.statements : blockStatements(scope)) {
      if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st;
    }
    if (ts.isModuleBlock(scope) || ts.isModuleDeclaration(scope)) {
      const value = valueDeclaredIn(scope, name);
      if (value !== undefined && ts.isFunctionDeclaration(value)) return value;
    }
    const d = declaredAt(scope, name, before);
    if (d !== undefined) {
      return d !== 'pattern' &&
        ts.isVariableDeclaration(d) &&
        d.initializer !== undefined &&
        (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))
        ? d.initializer
        : undefined;
    }
  }
  return undefined;
}

type Callee = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

function heldName(d: ts.VariableDeclaration): ts.Identifier | undefined {
  if ((ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const) === 0) return undefined;
  let e = d.initializer;
  while (
    e !== undefined &&
    (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e))
  ) {
    e = e.expression;
  }
  return e !== undefined && ts.isIdentifier(e) ? e : undefined;
}

function scopedDeclaration(name: string, at: ts.Node): ReturnType<typeof declaredAt> {
  for (let scope = at.parent as ts.Node | undefined; scope !== undefined; scope = scope.parent) {
    const d = declaredAt(scope, name, at.pos);
    if (d !== undefined) return d;
  }
  return undefined;
}

export function heldCalleeAt(name: string, at: ts.Node, depth = 0): Callee | undefined {
  const d = depth > 8 ? undefined : scopedDeclaration(name, at);
  const held =
    d !== undefined && d !== 'pattern' && ts.isVariableDeclaration(d) ? heldName(d) : undefined;
  if (held === undefined) return undefined;
  return calleeAt(held.text, held) ?? heldCalleeAt(held.text, held, depth + 1);
}

export function declaredLocally(name: string, at: ts.Node): boolean {
  return scopedDeclaration(name, at) !== undefined;
}
