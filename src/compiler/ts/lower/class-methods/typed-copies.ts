import type ts from 'typescript';
import { structT, type ShaderType } from '../../../../core/ir/types.js';
import { authorTypeText } from '../../context.js';
import { currentTypeArguments, withTypeArguments } from '../../generics.js';
import { takesWidthCopies } from '../../implicit-parameters.js';
import type { HandedSignature } from '../function/handed-signatures.js';
import {
  typedCopyFor,
  usesOwnTypeParameter,
  type CopySite,
  type TypedCopy,
} from '../function/typed-copies.js';
import type { ClassFunction } from './model.js';

export interface MemberCopy {
  readonly typed: ClassFunction;
  readonly widths: TypedCopy['widths'];
  readonly enter: TypedCopy['enter'];
  readonly fromCall: <T>(run: () => T) => T;
}

export const writtenMethod = (cf: ClassFunction): string =>
  cf.member === undefined || cf.shown.startsWith('super.')
    ? cf.shown
    : `${authorTypeText(structT(cf.struct.decl.name))}.${cf.member}`;

export const isGenericMethod = (cf: ClassFunction): boolean =>
  cf.takesFunctions !== undefined && cf.node !== undefined && usesOwnTypeParameter(cf.node);

export const copiesByTypeOnly = (cf: ClassFunction): boolean =>
  isGenericMethod(cf) && cf.takesFunctions!.size === 0 && !takesWidthCopies(cf.node!);

export function memberCopyFor(
  cf: ClassFunction,
  call: ts.CallExpression | ts.NewExpression,
  argTypes: readonly (ShaderType | undefined)[],
  handed: () => ReadonlyMap<number, HandedSignature>,
  site: CopySite,
): MemberCopy | undefined {
  const { node, stub } = cf;
  if (node === undefined) return undefined;
  const receivers = cf.kind === 'method' ? 1 : 0;
  const caller = currentTypeArguments();
  const fromCall = <T>(run: () => T): T => withTypeArguments(caller, run);
  if (cf.takesFunctions === undefined || cf.accessor !== undefined) return undefined;
  const copy = typedCopyFor(
    {
      node,
      generic: isGenericMethod(cf),
      shown: writtenMethod(cf),
      params: stub.params.slice(receivers),
      ret: stub.ret,
      around: cf.typeArguments,
      forbidSelf: cf.kind !== 'static',
    },
    call,
    argTypes,
    handed,
    site,
  );
  if (copy === undefined) return undefined;
  const params = [...stub.params.slice(0, receivers), ...copy.params];
  const typed = { ...cf, stub: { ...stub, params, ret: copy.ret } };
  return { typed, widths: copy.widths, enter: copy.enter, fromCall };
}
