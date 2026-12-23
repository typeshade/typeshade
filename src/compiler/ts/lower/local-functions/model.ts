import type {
  ArrowFunction,
  Expression,
  FunctionDeclaration,
  FunctionExpression,
  Identifier,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isIdentifier,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { functionTypeOf } from '../function-types.js';
import { functionAround, isValueRead, variableRead } from '../closures.js';
import { writtenInside } from '../../syntax/own-name.js';
import { writtenUnder } from '../../syntax/written-under.js';

export function declaresFunction(decl: Node): boolean {
  if (isVariableDeclaration(decl) || isFunctionDeclaration(decl)) {
    return localFunctionOf(decl) !== undefined;
  }
  return isParameterDeclaration(decl) && functionTypeOf(decl.type) !== undefined;
}

export type LocalFunctionNode = ArrowFunction | FunctionExpression | FunctionDeclaration;

export type LocalFunctionDecl = VariableDeclaration | FunctionDeclaration;

export interface LocalFunction {
  readonly node: LocalFunctionNode;
  readonly stub: FuncDecl;
  readonly localName: string;
  readonly ownerName: string;
  readonly decl: LocalFunctionDecl;
  readonly infers: boolean;
  readonly takesFunctions?: ReadonlySet<number>;
}

export function localFunctionOf(decl: LocalFunctionDecl): LocalFunctionNode | undefined {
  if (isFunctionDeclaration(decl)) return decl.body !== undefined ? decl : undefined;
  if (!decl.initializer || holdsAsValue(decl)) return undefined;
  const init = functionWritten(decl, decl.initializer);
  if (isArrowFunction(init) || isFunctionExpression(init)) return init;
  return undefined;
}

function functionWritten(decl: VariableDeclaration, init: Expression): Expression {
  if (functionAround(decl) === undefined) return writtenUnder(init);
  const inside = writtenInside(init);
  return inside !== init && readsItself(decl, inside, isValueRead) ? inside : init;
}

function holdsAsValue(decl: VariableDeclaration): boolean {
  return (
    functionAround(decl) !== undefined &&
    functionTypeOf(decl.type) !== undefined &&
    !readsItself(decl, decl.initializer!)
  );
}

function readsItself(
  decl: VariableDeclaration,
  at: Node,
  counts: (id: Identifier) => boolean = () => true,
): boolean {
  if (isIdentifier(at)) {
    const names = at === decl.name || (isFunctionExpression(at.parent) && at.parent.name === at);
    return !names && variableRead(at) === decl && counts(at);
  }
  let found = false;
  at.forEachChild((child) => {
    found = found || readsItself(decl, child, counts);
  });
  return found;
}

export function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: SourceFile,
  node: Node,
  message: string,
  code: (typeof TS_CODES)[keyof typeof TS_CODES],
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
