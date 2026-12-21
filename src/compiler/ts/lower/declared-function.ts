import type {
  ArrowFunction,
  Node,
  PropertyName,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
} from 'typescript/ast';
import { ModifierFlags } from 'typescript/ast';
import { isFunctionDeclaration } from 'typescript/ast/is';
import { getCombinedModifierFlags } from 'typescript/ast/utils';
import { stageCallOfFunction, type StageCall } from '../stage-call.js';
import { declaredNameOf } from '../syntax/declared-name.js';
import { fieldOf, isFieldFunction } from '../structs/field-function.js';

export type DeclaredFunction = FunctionDeclaration | FunctionExpression | ArrowFunction;

function stageCallHolding(fn: FunctionExpression | ArrowFunction): StageCall {
  const sc = stageCallOfFunction(fn);
  if (sc === undefined) throw new Error('a declared function expression is held by a stage call');
  return sc;
}

export const holderOf = (fn: DeclaredFunction): FunctionDeclaration | StageCall['declaration'] =>
  isFunctionDeclaration(fn) ? fn : stageCallHolding(fn).declaration;

export const declaredFunctionName = (fn: DeclaredFunction): Identifier | undefined =>
  holderOf(fn).name;

export const isExportedFunction = (fn: DeclaredFunction): boolean =>
  (getCombinedModifierFlags(holderOf(fn)) & ModifierFlags.Export) !== 0;

export const declarationSiteOf = (fn: DeclaredFunction): Node =>
  isFunctionDeclaration(fn) ? fn : stageCallHolding(fn).statement;

export function writtenNameOf(node: Node | undefined): PropertyName | undefined {
  if (node === undefined) return undefined;
  if (isFieldFunction(node)) return fieldOf(node).name;
  return stageCallOfFunction(node)?.declaration.name ?? declaredNameOf(node);
}
