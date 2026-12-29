import type { Node, SignatureDeclaration } from 'typescript/ast';
import { isArrayTypeNode, isParameterDeclaration } from 'typescript/ast/is';
import { IndexKind, TypeFlags } from 'typescript/sync';
import type { Checker, Signature, Symbol, Type } from 'typescript/sync';
import type { ArgumentPosition } from './call-sites.js';

export function isRestParameter(symbol: Symbol): boolean {
  const declaration = symbol.valueDeclaration?.resolve();
  return (
    declaration !== undefined &&
    isParameterDeclaration(declaration) &&
    declaration.dotDotDotToken !== undefined
  );
}

export function parameterTypeOfSignature(
  checker: Checker,
  signature: Signature,
  index: number,
  location: Node,
): Type | undefined {
  const parameters = signature.getParameters();
  const last = parameters[parameters.length - 1];
  const symbol =
    parameters[index] ?? (last !== undefined && isRestParameter(last) ? last : undefined);
  if (symbol === undefined) return undefined;
  const type = checker.getTypeOfSymbolAtLocation(symbol, location);
  if (!isRestParameter(symbol)) return type;
  return checker.getIndexTypeOfType(type, IndexKind.Number) ?? type;
}

export function inferredParameterOf(
  checker: Checker,
  position: ArgumentPosition,
  signature: Signature,
): Type | undefined {
  const declaration = signature.declaration?.resolve() as SignatureDeclaration | undefined;
  if (declaration === undefined) return undefined;
  const parameters = declaration.parameters;
  const last = parameters[parameters.length - 1];
  const parameter =
    parameters[position.index] ??
    (last !== undefined && last.dotDotDotToken !== undefined ? last : undefined);
  if (parameter === undefined) return undefined;
  const declared = parameter.type;
  if (declared === undefined) return undefined;
  const node =
    parameter.dotDotDotToken !== undefined && isArrayTypeNode(declared)
      ? declared.elementType
      : declared;
  const type = checker.getTypeAtLocation(node);
  return (type.flags & TypeFlags.TypeParameter) !== 0 ? type : undefined;
}
