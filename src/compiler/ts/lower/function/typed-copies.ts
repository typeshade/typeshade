import type {
  Expression,
  Node,
  NodeArray,
  SignatureDeclaration,
  SourceFile,
  TypeParameterDeclaration,
} from 'typescript/ast';
import { isIdentifier, isTypeReferenceNode } from 'typescript/ast/is';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import {
  currentTypeArguments,
  typeParameterNames,
  typeSuffix,
  withTypeArguments,
} from '../../generics.js';
import { takesWidthCopies } from '../../implicit-parameters.js';
import { argumentSitesOf } from '../../syntax/written-arguments.js';
import { currentCopy, inCopy } from '../../use-inference-copies.js';
import { functionParams } from '../function-types.js';
import { parseReturnType } from '../function-signature.js';
import { parseParams } from '../function-signature/parameters.js';
import { copyKey, typesKey } from './copy-key.js';
import type { HandedSignature } from './handed-signatures.js';
import { widthCopyFor, type WidthCopy } from './implicit-copies.js';
import { typeArgumentsFor } from './type-arguments.js';

type Within = <T>(run: () => T) => T;

export interface CopyPlace {
  readonly types: ReadonlyMap<string, ShaderType> | undefined;
  readonly tag: string | undefined;
}

export const currentPlace = (): CopyPlace => ({
  types: currentTypeArguments(),
  tag: currentCopy(),
});

export const within =
  (place: CopyPlace): Within =>
  (run) =>
    withTypeArguments(place.types, () => inCopy(place.tag, run));

export interface CopiedFunction {
  readonly node: SignatureDeclaration;
  readonly generic: boolean;
  readonly shown: string;
  readonly params: FuncDecl['params'];
  readonly ret: ShaderType;
  readonly around: CopyPlace;
}

export interface CopySite {
  readonly structs: readonly CollectedStruct[];
  readonly sf: SourceFile;
  readonly diags: TsCompilerDiagnostic[];
}

export interface TypedCopy {
  readonly params: FuncDecl['params'];
  readonly ret: ShaderType;
  readonly widths: WidthCopy | undefined;
  readonly enter: Within;
}

export const isGenericSignature = (node: SignatureDeclaration): boolean =>
  (node.typeParameters?.length ?? 0) > 0;

export function writesOwnTypeParameter(
  type: Node | undefined,
  node: SignatureDeclaration,
): boolean {
  const writes = (n: Node, own: ReadonlySet<string>): boolean => {
    if (isTypeReferenceNode(n) && isIdentifier(n.typeName) && own.has(n.typeName.text)) return true;
    const hidden = typeParameterNames(
      (n as { typeParameters?: NodeArray<TypeParameterDeclaration> }).typeParameters,
    );
    const seen = new Set([...own].filter((name) => !hidden.has(name)));
    return n.forEachChild((child) => writes(child, seen)) ?? false;
  };
  return type !== undefined && writes(type, typeParameterNames(node.typeParameters));
}

export const usesOwnTypeParameter = (node: SignatureDeclaration): boolean =>
  [...node.parameters, node.type, (node as { body?: Node }).body].some((part) =>
    writesOwnTypeParameter(part, node),
  );

export function typedCopyFor(
  fn: CopiedFunction,
  call: Expression,
  argTypes: readonly (ShaderType | undefined)[],
  handed: () => ReadonlyMap<number, HandedSignature>,
  site: CopySite,
): TypedCopy | undefined {
  const { node, params, ret, around } = fn;
  const widths = takesWidthCopies(node)
    ? widthCopyFor(node, argumentSitesOf(call, argTypes.length), argTypes)
    : undefined;
  const tag = widths?.tag ?? around.tag;
  if (!fn.generic) return { params, ret, widths, enter: within({ types: around.types, tag }) };
  const order = node.typeParameters!.map((p) => p.name.text);
  const args = typeArgumentsFor(
    node,
    order,
    call,
    argTypes,
    site.sf,
    site.diags,
    handed(),
    fn.shown,
  );
  if (args === undefined) return undefined;
  const bound = new Map([...(around.types ?? []), ...args]);
  const suffix = [...order.map((n) => typeSuffix(args.get(n)!)), widths?.suffix ?? '']
    .filter((part) => part !== '')
    .join('_');
  const key = copyKey(typesKey(order.map((n) => args.get(n)!)), widths?.key);
  const copy = { bound: widths?.bound ?? new Map(), tag: widths?.tag, suffix, key };
  return withTypeArguments(bound, () => {
    const fnAt = functionParams(node);
    const typed = parseParams(
      node.parameters.filter((_, i) => !fnAt.has(i)),
      site.sf,
      site.diags,
      site.structs,
      undefined,
      {
        owner: fn.shown,
        references: true,
      },
    );
    const result = writesOwnTypeParameter(node.type, node)
      ? parseReturnType(node.type, site.sf, site.diags, site.structs, undefined)
      : ret;
    if (typed === undefined || result === undefined) return undefined;
    return { params: typed, ret: result, widths: copy, enter: within({ types: bound, tag }) };
  });
}
