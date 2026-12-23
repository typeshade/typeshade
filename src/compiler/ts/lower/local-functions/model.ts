import type {
  ArrowFunction,
  FunctionDeclaration,
  FunctionExpression,
  Node,
  SourceFile,
  VariableDeclaration,
} from 'typescript/ast';
import {
  isArrowFunction,
  isFunctionDeclaration,
  isFunctionExpression,
  isParameterDeclaration,
  isVariableDeclaration,
} from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { functionTypeOf } from '../function-types.js';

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
  const init = decl.initializer;
  if (!init) return undefined;
  if (isArrowFunction(init) || isFunctionExpression(init)) return init;
  return undefined;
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
