import {
  SyntaxKind,
  type CallExpression,
  type NewExpression,
  type Node,
  type TypeParameterDeclaration,
} from 'typescript/ast';
import {
  isArrayBindingPattern,
  isCallExpression,
  isClassLikeDeclaration,
  isInterfaceDeclaration,
  isObjectBindingPattern,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import {
  SymbolFlags,
  SymbolFormatFlags,
  TypeFormatFlags,
  type Signature,
  type Symbol,
  type Type,
  type TypeParameter,
} from 'typescript/sync';
import { patternSpelling } from '../../compiler/ts/syntax/pattern-spelling.js';
import type { ProgramView } from '../session/program-view.js';
import { doubleQuoted, printedLikeTypeScript } from './printed-text.js';
import type { Subject } from './subject.js';

const SHOWN =
  TypeFormatFlags.MultilineObjectLiterals | TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

const SIGNATURE_SHOWN = SHOWN | TypeFormatFlags.OmitParameterModifiers;

const NAME_SHOWN =
  SymbolFormatFlags.WriteTypeParametersOrArguments |
  SymbolFormatFlags.UseOnlyExternalAliasing |
  SymbolFormatFlags.AllowAnyNodeKind |
  SymbolFormatFlags.UseAliasDefinedOutsideCurrentScope;

function printedWithPatterns(view: ProgramView, node: Node): string {
  const print = (n: Node): string => printedLikeTypeScript(view.api.printer.printNode(n));
  let out = print(node);
  const visit = (n: Node): void => {
    if (isObjectBindingPattern(n) || isArrayBindingPattern(n))
      out = out.replace(print(n), patternSpelling(n, print));
    else n.forEachChild(visit);
  };
  visit(node);
  return out;
}

export function typeText(view: ProgramView, type: Type, at: Node, flags = 0): string {
  const node = view.checker.typeToTypeNode(type, at, SHOWN | flags);
  return node === undefined
    ? view.checker.typeToString(type, at, SHOWN | flags)
    : printedWithPatterns(view, node);
}

export function signatureText(
  view: ProgramView,
  signature: Signature,
  at: Node,
  arrow = false,
): string {
  const kind = arrow ? SyntaxKind.FunctionType : SyntaxKind.CallSignature;
  const node = view.checker.signatureToSignatureDeclaration(signature, kind, at, SIGNATURE_SHOWN);
  if (node === undefined) return view.checker.signatureToString(signature, at, SIGNATURE_SHOWN);
  const given = signature.getTypeArguments();
  const prefix =
    given.length === 0 ? '' : `<${given.map((type) => typeText(view, type, at)).join(', ')}>`;
  const printed = printedWithPatterns(view, node);
  return `${prefix}${printed.replace(/;$/, '')}`;
}

export function calledText(
  subject: Subject,
  call: CallExpression | NewExpression,
  arrow = false,
): string | undefined {
  return isCallExpression(call) ? subject.called?.text(call, arrow) : undefined;
}

export function nameText(view: ProgramView, symbol: Symbol, at: Node): string {
  return view.checker.symbolToString(symbol, at.getSourceFile(), SymbolFlags.None, NAME_SHOWN);
}

export function writtenText(view: ProgramView, node: Node): string {
  return doubleQuoted(view.api.printer.printNode(node).replace(/\s*\n\s*/g, ' '));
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
