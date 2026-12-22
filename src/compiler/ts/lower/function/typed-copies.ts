import ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CollectedStruct } from '../../struct-model.js';
import { typeParameterNames, typeSuffix, withTypeArguments } from '../../generics.js';
import { takesWidthCopies } from '../../implicit-parameters.js';
import { inCopy } from '../../use-inference-copies.js';
import { functionParams } from '../function-types.js';
import { parseReturnType } from '../function-signature.js';
import { parseParams } from '../function-signature/parameters.js';
import type { HandedSignature } from './handed-signatures.js';
import { widthCopyFor, type WidthCopy } from './implicit-copies.js';
import { typeArgumentsFor } from './type-arguments.js';

type TypeArguments = ReadonlyMap<string, ShaderType>;

export interface CopiedFunction {
  readonly node: ts.SignatureDeclaration;
  readonly generic: boolean;
  readonly shown: string;
  readonly params: FuncDecl['params'];
  readonly ret: ShaderType;
  readonly around: TypeArguments | undefined;
  readonly forbidSelf?: boolean;
}

export interface CopySite {
  readonly structs: readonly CollectedStruct[];
  readonly sf: ts.SourceFile;
  readonly diags: TsCompilerDiagnostic[];
}

export interface TypedCopy {
  readonly params: FuncDecl['params'];
  readonly ret: ShaderType;
  readonly widths: WidthCopy | undefined;
  readonly enter: <T>(run: () => T) => T;
}

export const isGenericSignature = (node: ts.SignatureDeclaration): boolean =>
  (node.typeParameters?.length ?? 0) > 0;

export function writesOwnTypeParameter(
  type: ts.Node | undefined,
  node: ts.SignatureDeclaration,
): boolean {
  const writes = (n: ts.Node, own: ReadonlySet<string>): boolean => {
    if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) && own.has(n.typeName.text))
      return true;
    const hidden = typeParameterNames(
      (n as { typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> }).typeParameters,
    );
    const seen = new Set([...own].filter((name) => !hidden.has(name)));
    return ts.forEachChild(n, (child) => writes(child, seen)) ?? false;
  };
  return type !== undefined && writes(type, typeParameterNames(node.typeParameters));
}

export const usesOwnTypeParameter = (node: ts.SignatureDeclaration): boolean =>
  [...node.parameters, node.type, (node as { body?: ts.Node }).body].some((part) =>
    writesOwnTypeParameter(part, node),
  );

const entered =
  (bound: TypeArguments | undefined, widths: WidthCopy | undefined) =>
  <T>(run: () => T): T =>
    withTypeArguments(bound, () => (widths?.tag === undefined ? run() : inCopy(widths.tag, run)));

export function typedCopyFor(
  fn: CopiedFunction,
  call: ts.CallExpression | ts.NewExpression,
  argTypes: readonly (ShaderType | undefined)[],
  handed: () => ReadonlyMap<number, HandedSignature>,
  site: CopySite,
): TypedCopy | undefined {
  const { node, params, ret, around } = fn;
  const widths = takesWidthCopies(node)
    ? widthCopyFor(node, call.arguments ?? [], argTypes)
    : undefined;
  if (!fn.generic || !ts.isCallExpression(call))
    return { params, ret, widths, enter: entered(around, widths) };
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
  const bound = new Map([...(around ?? []), ...args]);
  const suffix = [...order.map((n) => typeSuffix(args.get(n)!)), widths?.suffix ?? '']
    .filter((part) => part !== '')
    .join('_');
  const copy = { bound: widths?.bound ?? new Map(), tag: widths?.tag, suffix };
  return withTypeArguments(bound, () => {
    const fnAt = functionParams(node);
    const typed = parseParams(
      node.parameters.filter((_, i) => !fnAt.has(i)),
      site.sf,
      site.diags,
      site.structs,
      undefined,
      { owner: fn.shown, ...(fn.forbidSelf === true ? { forbidSelf: true } : {}) },
    );
    const result = writesOwnTypeParameter(node.type, node)
      ? parseReturnType(node.type, site.sf, site.diags, site.structs, undefined)
      : ret;
    if (typed === undefined || result === undefined) return undefined;
    return { params: typed, ret: result, widths: copy, enter: entered(bound, copy) };
  });
}
