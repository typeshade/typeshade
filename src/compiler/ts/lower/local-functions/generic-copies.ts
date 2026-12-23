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
import { currentCopy, inCopy } from '../../use-inference-copies.js';
import type { Around, LiftedThis } from './captures.js';
import { argumentSitesOf } from '../../syntax/written-arguments.js';
import type { LocalFunction } from './model.js';

type Within = <T>(run: () => T) => T;

export interface CopyPlace {
  readonly types: ReadonlyMap<string, ShaderType> | undefined;
  readonly tag: string | undefined;
}

export interface LocalTemplate {
  readonly fn: LocalFunction;
  readonly self: LiftedThis | undefined;
  readonly handed: Around;
  readonly declared: CopyPlace;
}

export interface LocalCopy {
  readonly fn: LocalFunction;
  readonly widths: WidthCopy | undefined;
  readonly enter: Within;
  readonly atCall: Within;
}

export const currentPlace = (): CopyPlace => ({
  types: currentTypeArguments(),
  tag: currentCopy(),
});

const within =
  (place: CopyPlace): Within =>
  (run) =>
    withTypeArguments(place.types, () => inCopy(place.tag, run));

export const isGenericLocal = (node: SignatureDeclaration): boolean =>
  (node.typeParameters?.length ?? 0) > 0;

export function localCopyFor(
  { fn, declared }: LocalTemplate,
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
  const atCall = within(currentPlace());
  const tag = widths?.tag ?? declared.tag;
  if (order.length === 0) {
    return { fn, widths, enter: within({ types: declared.types, tag }), atCall };
  }
  const args = typeArgumentsFor(fn.node, order, call, argTypes, sf, diags, new Map(), fn.localName);
  if (args === undefined) return undefined;
  const bound = new Map([...(declared.types ?? []), ...args]);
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
    return { fn: { ...fn, stub }, widths: copy, enter: within({ types: bound, tag }), atCall };
  });
}
