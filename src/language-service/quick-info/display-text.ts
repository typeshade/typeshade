import type { Node, TypeParameterDeclaration } from 'typescript/ast';
import {
  isClassLikeDeclaration,
  isInterfaceDeclaration,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import {
  SymbolFormatFlags,
  TypeFormatFlags,
  type Signature,
  type Symbol,
  type Type,
  type TypeParameter,
} from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';

const SHOWN =
  TypeFormatFlags.MultilineObjectLiterals | TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

const SIGNATURE_SHOWN =
  SHOWN | TypeFormatFlags.WriteTypeArgumentsOfSignature | TypeFormatFlags.OmitParameterModifiers;

const NAME_SHOWN =
  SymbolFormatFlags.WriteTypeParametersOrArguments |
  SymbolFormatFlags.UseOnlyExternalAliasing |
  SymbolFormatFlags.AllowAnyNodeKind |
  SymbolFormatFlags.UseAliasDefinedOutsideCurrentScope;

export function typeText(view: ProgramView, type: Type, at: Node, flags = 0): string {
  return view.checker.typeToString(type, at, SHOWN | flags);
}

export function signatureText(
  view: ProgramView,
  signature: Signature,
  at: Node,
  flags = 0,
): string {
  const style = signature.isConstruct ? TypeFormatFlags.WriteCallStyleSignature : 0;
  return view.checker.signatureToString(signature, at, SIGNATURE_SHOWN | style | flags);
}

export function nameText(view: ProgramView, symbol: Symbol, at: Node): string {
  return view.checker.symbolToString(symbol, at.getSourceFile(), undefined, NAME_SHOWN);
}

export function writtenText(view: ProgramView, node: Node): string {
  return view.api.printer
    .printNode(node)
    .replace(/\s*\n\s*/g, ' ')
    .replace(/'((?:[^'\\"]|\\.)*)'/g, '"$1"');
}

function typeParameterText(
  view: ProgramView,
  parameter: TypeParameterDeclaration,
  at: Node,
): string {
  const { checker } = view;
  const type = checker.getDeclaredTypeOfSymbol(
    checker.getSymbolOfDeclaration(parameter),
  ) as TypeParameter;
  const fallback = type.getDefault();
  return [
    parameter.name.text,
    ...(parameter.constraint === undefined
      ? []
      : [`extends ${writtenText(view, parameter.constraint)}`]),
    ...(fallback === undefined
      ? []
      : [`= ${typeText(view, fallback, at, TypeFormatFlags.NoTruncation)}`]),
  ].join(' ');
}

export function typeParametersText(view: ProgramView, symbol: Symbol, at: Node): string {
  const declared = symbol.declarations
    .flatMap((handle) => handle.resolve(view.project) ?? [])
    .find(
      (d) =>
        (isClassLikeDeclaration(d) || isInterfaceDeclaration(d) || isTypeAliasDeclaration(d)) &&
        d.typeParameters !== undefined,
    ) as { typeParameters: readonly TypeParameterDeclaration[] } | undefined;
  return declared === undefined
    ? ''
    : `<${declared.typeParameters.map((p) => typeParameterText(view, p, at)).join(', ')}>`;
}
