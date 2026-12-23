import { SyntaxKind } from 'typescript/ast';
import type { MethodDeclaration, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { hasNoWrittenResult } from '../../abstract-const.js';
import { callerClassForm } from '../../class-names/static-this.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { isGenericClass } from '../../generic-structs.js';
import type { CollectedStruct } from '../../struct-model.js';
import { fieldOf, isFieldFunction, ownParameters } from '../../structs/field-function.js';
import type { FieldFunction } from '../../struct-model.js';
import { TS_CODES } from '../../codes.js';
import { makeDiagnostic } from '../../diagnostic.js';
import {
  contractTypeOf,
  refusedContractSentence,
  typedSignature,
  type TypedSignature,
} from '../local-functions/typed-signature.js';
import { parseReturnType } from '../function-signature.js';
import { parseParams } from '../function-signature/parameters.js';
import type { MemberFunction } from './model.js';

export function methodSignature(
  method: MemberFunction,
  shown: string,
  isStatic: boolean,
  selfT: ShaderType,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
  structs: readonly CollectedStruct[],
  skip: ReadonlySet<number> = new Set(),
):
  | {
      params: FuncDecl['params'];
      ret: ShaderType;
      infers?: true;
      callerClass?: true;
      apply?: (stub: FuncDecl) => void;
    }
  | undefined {
  if (isStatic && isFieldFunction(method) && ownParameters(method) === method.parameters) {
    const held = staticFieldSignature(method, shown, sourceFile, diagnostics);
    if (held !== null) return held;
  }
  const caller = isStatic && !isFieldFunction(method) ? callerClassForm(method) : undefined;
  const written = ownParameters(method).filter(
    (p, i) => !skip.has(i) && !(caller !== undefined && p === caller.thisParam),
  );
  const params = parseParams(written, sourceFile, diagnostics, structs, undefined, {
    owner: shown,
    forbidSelf: !isStatic,
    references: true,
  });
  if (!params) return undefined;
  if (caller !== undefined) {
    const constraint = (method as MethodDeclaration).typeParameters?.find(
      (p) => p.name.text === caller.typeParam,
    )?.constraint;
    if (
      selfT.kind === 'struct' &&
      isGenericClass(selfT.name, sourceFile) &&
      constraint !== undefined
    ) {
      const bound = parseReturnType(constraint, sourceFile, diagnostics, structs, undefined);
      if (!bound) return undefined;
      return { params, ret: bound, callerClass: true };
    }
    return { params, ret: selfT, callerClass: true };
  }
  if (method.type?.kind === SyntaxKind.ThisType) return { params, ret: selfT };
  const infers = hasNoWrittenResult(method, sourceFile);
  const ret = parseReturnType(
    infers ? undefined : method.type,
    sourceFile,
    diagnostics,
    structs,
    undefined,
  );
  if (!ret) return undefined;
  return infers ? { params, ret, infers: true } : { params, ret };
}

function staticFieldSignature(
  method: FieldFunction,
  shown: string,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): TypedSignature | undefined | null {
  const field = fieldOf(method);
  const contract = contractTypeOf(field);
  if (contract === undefined) return null;
  const sentence = refusedContractSentence(shown, contract, sourceFile);
  if (sentence === undefined) return typedSignature(field, method, sourceFile, diagnostics);
  diagnostics.push(makeDiagnostic(sourceFile, contract, sentence, TS_CODES.FUNCTION_SHAPE));
  return undefined;
}
