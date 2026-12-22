import { SyntaxKind } from 'typescript/ast';
import type { Identifier, ParameterDeclaration, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import type { ShaderType } from '../../../../core/ir/types.js';
import { attributeTypeOf } from '../../attribute-types.js';
import { boundTypeArgument } from '../../generics.js';
import {
  implicitParameterName,
  isImplicitParameter,
  openWidthName,
} from '../../implicit-parameters.js';
import { f32T } from '../../../../core/ir/types.js';
import { decidedType, keyOf, type InferredValue } from '../../use-inference.js';

type Param = FuncDecl['params'][number];

const bodyDecided = new WeakSet<Param>();

export const markBodyDecided = (param: Param): void => {
  bodyDecided.add(param);
};

export const isBodyDecided = (param: Param): boolean => bodyDecided.has(param);

export const decidedByBody = (
  declared: ParameterDeclaration,
  sourceFile: SourceFile,
): ShaderType | undefined => decidedType(sourceFile, declared);

export function bodyDecidedValue(
  declared: ParameterDeclaration,
  param: Param,
  sourceFile: SourceFile,
): InferredValue {
  const type = decidedType(sourceFile, declared);
  return {
    decl: declared,
    key: keyOf(declared),
    name: param.name,
    perUse: true,
    written: param.name,
    ...(type !== undefined ? { type } : {}),
  };
}

export function writesLocationNumber(p: ParameterDeclaration): boolean {
  const written = attributeTypeOf(p.type);
  return (
    written !== undefined &&
    (written.typeName as Identifier).text === 'location' &&
    written.typeArguments?.[written.typeArguments.length - 1]?.kind === SyntaxKind.NumberKeyword
  );
}

export function implicitWidthOf(
  p: ParameterDeclaration,
  sourceFile: SourceFile,
): { readonly implicit: ShaderType | undefined; readonly deferred: boolean } {
  if (!isImplicitParameter(p)) return { implicit: undefined, deferred: false };
  const name = implicitParameterName(p);
  const bound = boundTypeArgument(name);
  const open = boundTypeArgument(openWidthName(name)) !== undefined;
  return {
    implicit: open
      ? (decidedByBody(p, sourceFile) ?? bound)
      : (bound ?? decidedByBody(p, sourceFile) ?? f32T),
    deferred: bound === undefined || open,
  };
}
