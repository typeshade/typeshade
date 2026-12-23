import type { InferredValue } from '../../use-inference.js';
import type { Carried, AbstractConst } from '../../abstract-const/types.js';
import { writtenNumber } from '../../abstract-const/written-syntax.js';
import type { Node, SourceFile, VariableDeclaration } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { LoweringScope, Binding } from '../../context.js';
import { declaringNode } from '../closures.js';
import { TS_CODES } from '../../codes.js';
import { pushDiag } from '../push-diag.js';

const isWrittenNumber = (decl: VariableDeclaration, nameNode: Node): boolean =>
  nameNode === decl.name &&
  decl.initializer !== undefined &&
  writtenNumber(decl.initializer) !== undefined;

export function defineLocal(
  name: string,
  type: ShaderType,
  mutable: boolean,
  constValue: number | boolean | undefined,
  decl: VariableDeclaration,
  sourceFile: SourceFile,
  scope: LoweringScope,
  diagnostics: TsCompilerDiagnostic[],
  aliasOf?: string,
  nameNode: Node = decl.name,
  indexConstValue?: number,
  abstract?: AbstractConst,
  carries?: Carried,
  inferred?: InferredValue,
  known: Pick<Binding, 'untypedInteger' | 'isOneNumber'> = {},
): Binding | undefined {
  let bound: Binding;
  try {
    bound = scope.define({
      kind: 'local',
      name,
      type,
      mutable,
      constValue,
      indexConstValue,
      isOneNumber: isWrittenNumber(decl, nameNode),
      ...(aliasOf !== undefined ? { aliasOf } : {}),
      ...(abstract !== undefined ? { abstract } : {}),
      ...(carries !== undefined ? { carries } : {}),
      ...(inferred !== undefined ? { inferred } : {}),
      ...known,
    });
  } catch (e) {
    pushDiag(
      diagnostics,
      sourceFile,
      nameNode,
      e instanceof Error ? e.message : String(e),
      TS_CODES.DUPLICATE_SYMBOL,
    );
    return undefined;
  }
  scope.recordDeclaration(sourceFile, nameNode, { name, kind: 'local', type, mutable });
  scope.bindDeclaration(declaringNode(decl, name), bound);
  return bound;
}
