import { NodeFlags } from 'typescript/ast';
import type {
  ArrowFunction,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isModuleBlock,
  isModuleDeclaration,
  isNonNullExpression,
  isParenthesizedExpression,
  isSourceFile,
  isVariableDeclaration,
} from 'typescript/ast/is';
import { getCombinedNodeFlags } from 'typescript/ast/utils';
import { valueDeclaredIn } from '../declared-name.js';
import { blockStatements } from '../scope-statements.js';
import { declaredAt } from './declaration-of.js';
import { isAssertion } from '../syntax/wrapper.js';

export function calleeAt(
  name: string,
  at: Node,
  before = at.pos,
): FunctionDeclaration | ArrowFunction | FunctionExpression | undefined {
  for (let scope = at.parent as Node | undefined; scope !== undefined; scope = scope.parent) {
    for (const st of isSourceFile(scope) ? scope.statements : blockStatements(scope)) {
      if (isFunctionDeclaration(st) && st.name?.text === name) return st;
    }
    if (isModuleBlock(scope) || isModuleDeclaration(scope)) {
      const value = valueDeclaredIn(scope, name);
      if (value !== undefined && isFunctionDeclaration(value)) return value;
    }
    const d = declaredAt(scope, name, before);
    if (d !== undefined) {
      return d !== 'pattern' &&
        isVariableDeclaration(d) &&
        d.initializer !== undefined &&
        (isArrowFunction(d.initializer) || isFunctionExpression(d.initializer))
        ? d.initializer
        : undefined;
    }
  }
  return undefined;
}

type Callee = FunctionDeclaration | ArrowFunction | FunctionExpression;

function heldName(d: VariableDeclaration): Identifier | undefined {
  if ((getCombinedNodeFlags(d) & NodeFlags.Const) === 0) return undefined;
  let e = d.initializer;
  while (
    e !== undefined &&
    (isParenthesizedExpression(e) || isAssertion(e) || isNonNullExpression(e))
  ) {
    e = e.expression;
  }
  return e !== undefined && isIdentifier(e) ? e : undefined;
}

function scopedDeclaration(name: string, at: Node): ReturnType<typeof declaredAt> {
  for (let scope = at.parent as Node | undefined; scope !== undefined; scope = scope.parent) {
    const d = declaredAt(scope, name, at.pos);
    if (d !== undefined) return d;
  }
  return undefined;
}

export function heldCalleeAt(name: string, at: Node, depth = 0): Callee | undefined {
  const d = depth > 8 ? undefined : scopedDeclaration(name, at);
  const held =
    d !== undefined && d !== 'pattern' && isVariableDeclaration(d) ? heldName(d) : undefined;
  if (held === undefined) return undefined;
  return calleeAt(held.text, held) ?? heldCalleeAt(held.text, held, depth + 1);
}

export function declaredLocally(name: string, at: Node): boolean {
  return scopedDeclaration(name, at) !== undefined;
}
