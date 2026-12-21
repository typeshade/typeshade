import { ts } from '../../api/index.js';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import { functionTypeOf } from '../function-types.js';

export function declaresFunction(decl: ts.Node): boolean {
  if (ts.isVariableDeclaration(decl) || ts.isFunctionDeclaration(decl)) {
    return localFunctionOf(decl) !== undefined;
  }
  return ts.isParameter(decl) && functionTypeOf(decl.type) !== undefined;
}

export type LocalFunctionNode = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;

export type LocalFunctionDecl = ts.VariableDeclaration | ts.FunctionDeclaration;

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
  if (ts.isFunctionDeclaration(decl)) return decl.body !== undefined ? decl : undefined;
  const init = decl.initializer;
  if (!init) return undefined;
  if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  return undefined;
}

export function push(
  diagnostics: TsCompilerDiagnostic[],
  sourceFile: ts.SourceFile,
  node: ts.Node,
  message: string,
  code: (typeof TS_CODES)[keyof typeof TS_CODES],
): void {
  diagnostics.push(makeDiagnostic(sourceFile, node, message, code));
}
