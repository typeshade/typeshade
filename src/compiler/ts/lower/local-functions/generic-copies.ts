import type { Expression, SignatureDeclaration, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { currentTypeArguments, typeSuffix, withTypeArguments } from '../../generics.js';
import { takesWidthCopies } from '../../implicit-parameters.js';
import { recordLocalFunction, writtenFunctionOf } from '../../namespaces.js';
import { parseReturnType } from '../function-signature.js';
import { parseParams } from '../function-signature/parameters.js';
import { widthCopyFor, type WidthCopy } from '../function/implicit-copies.js';
import { typeArgumentsFor } from '../function/type-arguments.js';
import { functionParams } from '../function-types.js';
import { inCopy } from '../../use-inference-copies.js';
import { argumentSitesOf } from '../../syntax/written-arguments.js';
import type { LocalFunction } from './model.js';

export interface LocalCopy {
  readonly fn: LocalFunction;
  readonly widths: WidthCopy | undefined;
  readonly enter: <T>(run: () => T) => T;
}

const entered =
  (bound: ReadonlyMap<string, ShaderType> | undefined, widths: WidthCopy | undefined) =>
  <T>(run: () => T): T =>
    withTypeArguments(bound, () => (widths?.tag === undefined ? run() : inCopy(widths.tag, run)));

export const isGenericLocal = (node: SignatureDeclaration): boolean =>
  (node.typeParameters?.length ?? 0) > 0;

export function localCopyFor(
  fn: LocalFunction,
  call: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  structs: readonly CollectedStruct[],
  sf: SourceFile,
  diags: TsCompilerDiagnostic[],
): LocalCopy | undefined {
  const widths = takesWidthCopies(fn.node)
    ? widthCopyFor(fn.node, argumentSitesOf(call, argTypes.length), argTypes)
    : undefined;
  const order = (fn.node.typeParameters ?? []).map((p) => p.name.text);
  if (order.length === 0) return { fn, widths, enter: entered(currentTypeArguments(), widths) };
  const args = typeArgumentsFor(fn.node, order, call, argTypes, sf, diags, new Map(), fn.localName);
  if (args === undefined) return undefined;
  const bound = new Map([...(currentTypeArguments() ?? []), ...args]);
  const suffix = [...order.map((n) => typeSuffix(args.get(n)!)), widths?.suffix ?? '']
    .filter((part) => part !== '')
    .join('_');
  return withTypeArguments(bound, () => {
    const fnAt = functionParams(fn.node);
    const params = parseParams(
      fn.node.parameters.filter((_, i) => !fnAt.has(i)),
      sf,
      diags,
      structs,
      undefined,
      { owner: fn.localName, references: true },
    );
    const ret = parseReturnType(
      fn.infers ? undefined : fn.node.type,
      sf,
      diags,
      structs,
      undefined,
    );
    if (params === undefined || ret === undefined) return undefined;
    const stub = { ...fn.stub, params, ret };
    const written = writtenFunctionOf(fn.stub);
    if (written !== undefined) recordLocalFunction(stub, written);
    const copy = { bound: widths?.bound ?? new Map(), tag: widths?.tag, suffix };
    return { fn: { ...fn, stub }, widths: copy, enter: entered(bound, copy) };
  });
}
