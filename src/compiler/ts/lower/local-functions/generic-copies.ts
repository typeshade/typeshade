import type { Expression, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { recordLocalFunction, writtenFunctionOf } from '../../namespaces.js';
import type { WidthCopy } from '../function/implicit-copies.js';
import {
  currentPlace,
  isGenericSignature,
  typedCopyFor,
  within,
  type CopyPlace,
  type TypedCopy,
} from '../function/typed-copies.js';
import type { Around, LiftedThis } from './captures.js';
import type { LocalFunction } from './model.js';

export interface LocalTemplate {
  readonly fn: LocalFunction;
  readonly self: LiftedThis | undefined;
  readonly handed: Around;
  readonly declared: CopyPlace;
}

export interface LocalCopy {
  readonly fn: LocalFunction;
  readonly widths: WidthCopy | undefined;
  readonly enter: TypedCopy['enter'];
  readonly atCall: TypedCopy['enter'];
}

export function localCopyFor(
  { fn, declared }: LocalTemplate,
  call: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  structs: readonly CollectedStruct[],
  sf: SourceFile,
  diags: TsCompilerDiagnostic[],
): LocalCopy | undefined {
  const atCall = within(currentPlace());
  const generic = isGenericSignature(fn.node);
  const copy = typedCopyFor(
    {
      node: fn.node,
      generic,
      shown: fn.localName,
      params: fn.stub.params,
      ret: fn.stub.ret,
      around: declared,
    },
    call,
    argTypes,
    () => new Map(),
    { structs, sf, diags },
  );
  if (copy === undefined) return undefined;
  const { widths, enter } = copy;
  if (!generic) return { fn, widths, enter, atCall };
  const stub = { ...fn.stub, params: copy.params, ret: copy.ret };
  const written = writtenFunctionOf(fn.stub);
  if (written !== undefined) recordLocalFunction(stub, written);
  return { fn: { ...fn, stub }, widths, enter, atCall };
}
