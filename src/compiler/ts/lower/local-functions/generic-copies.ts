import type ts from 'typescript';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { currentTypeArguments } from '../../generics.js';
import { recordLocalFunction, writtenFunctionOf } from '../../namespaces.js';
import type { WidthCopy } from '../function/implicit-copies.js';
import { isGenericSignature, typedCopyFor } from '../function/typed-copies.js';
import type { LocalFunction } from './model.js';

export interface LocalCopy {
  readonly fn: LocalFunction;
  readonly widths: WidthCopy | undefined;
  readonly enter: <T>(run: () => T) => T;
}

export function localCopyFor(
  fn: LocalFunction,
  call: ts.CallExpression,
  argTypes: readonly (ShaderType | undefined)[],
  structs: readonly CollectedStruct[],
  sf: ts.SourceFile,
  diags: TsCompilerDiagnostic[],
): LocalCopy | undefined {
  const copy = typedCopyFor(
    {
      node: fn.node,
      generic: isGenericSignature(fn.node),
      shown: fn.localName,
      params: fn.stub.params,
      ret: fn.stub.ret,
      around: currentTypeArguments(),
    },
    call,
    argTypes,
    () => new Map(),
    { structs, sf, diags },
  );
  if (copy === undefined || !isGenericSignature(fn.node)) return copy && { ...copy, fn };
  const stub = { ...fn.stub, params: copy.params, ret: copy.ret };
  const written = writtenFunctionOf(fn.stub);
  if (written !== undefined) recordLocalFunction(stub, written);
  return { fn: { ...fn, stub }, widths: copy.widths, enter: copy.enter };
}
