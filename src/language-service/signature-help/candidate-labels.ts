import type { Node, ParameterDeclaration, TypeParameterDeclaration } from 'typescript/ast';
import { getJSDocCommentsAndTags, getTextOfJSDocComment } from 'typescript/ast';
import {
  isIdentifier,
  isJSDoc,
  isJSDocParameterTag,
  isMethodDeclaration,
  isParameterDeclaration,
  isTypeParameterDeclaration,
} from 'typescript/ast/is';
import { TypeFormatFlags } from 'typescript/sync';
import type { Signature, Symbol, Type } from 'typescript/sync';
import { patternText } from '../../compiler/ts/lower/function-signature/pattern-parameter.js';
import { readViewName } from '../hover/read-view.js';
import type { ProgramView } from '../session/program-view.js';

const TYPE_TEXT_FLAGS = TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

export interface CandidateParameter {
  readonly label: string;
  readonly documentation: string | undefined;
  readonly optional: boolean;
  readonly rest: boolean;
}

export interface SignatureCandidate {
  readonly signature: Signature;
  readonly label: string;
  readonly documentation: string | undefined;
  readonly typeParameters: readonly string[];
  readonly parameters: readonly CandidateParameter[];
}

// Why: 7.1 spells a string literal type with single quotes and 5.6 spelled it with double quotes.
function doubleQuoted(text: string): string {
  return text.replace(/'([^'"\\]*)'/g, '"$1"');
}

export function writtenText(view: ProgramView, node: Node): string {
  return doubleQuoted(view.api.printer.printNode(node).replace(/\s+/g, ' '));
}

export function typeText(view: ProgramView, type: Type, enclosing: Node): string {
  return (
    readViewName(view, type, enclosing) ??
    doubleQuoted(view.checker.typeToString(type, enclosing, TYPE_TEXT_FLAGS))
  );
}

export function typeParameterDeclarationText(
  view: ProgramView,
  declaration: TypeParameterDeclaration,
): string {
  return (
    declaration.name.text +
    (declaration.constraint === undefined
      ? ''
      : ` extends ${writtenText(view, declaration.constraint)}`) +
    (declaration.defaultType === undefined
      ? ''
      : ` = ${writtenText(view, declaration.defaultType)}`)
  );
}

function resolvedDeclaration(view: ProgramView, symbol: Symbol | undefined): Node | undefined {
  return symbol?.declarations[0]?.resolve(view.project);
}

function typeParameterText(view: ProgramView, parameter: Type, enclosing: Node): string {
  const declaration = resolvedDeclaration(view, parameter.getSymbol());
  return declaration !== undefined && isTypeParameterDeclaration(declaration)
    ? typeParameterDeclarationText(view, declaration)
    : typeText(view, parameter, enclosing);
}

function parameterDeclarationOf(
  view: ProgramView,
  symbol: Symbol,
): ParameterDeclaration | undefined {
  const declaration: Node | undefined = symbol.valueDeclaration?.resolve(view.project);
  return declaration !== undefined && isParameterDeclaration(declaration) ? declaration : undefined;
}

function writtenParameterDocumentation(declaration: ParameterDeclaration | undefined): string {
  if (declaration === undefined || !isIdentifier(declaration.name)) return '';
  const name = declaration.name.text;
  return getJSDocCommentsAndTags(declaration)
    .filter(isJSDocParameterTag)
    .filter((tag) => isIdentifier(tag.name) && tag.name.text === name)
    .map((tag) => getTextOfJSDocComment(tag.comment) ?? '')
    .filter((text) => text !== '')
    .join('\n');
}

const writtenName = (declaration: ParameterDeclaration | undefined, symbol: Symbol): string =>
  declaration === undefined || isIdentifier(declaration.name)
    ? symbol.name
    : patternText(declaration.name, declaration.getSourceFile());

function parameterOf(view: ProgramView, symbol: Symbol, enclosing: Node): CandidateParameter {
  const { checker } = view;
  const declaration = parameterDeclarationOf(view, symbol);
  const rest = declaration?.dotDotDotToken !== undefined;
  const optional =
    declaration?.questionToken !== undefined || declaration?.initializer !== undefined;
  const symbolType = checker.getTypeOfSymbol(symbol);
  const present = optional ? checker.getNonNullableType(symbolType) : symbolType;
  const declaredType =
    declaration?.type === undefined ? undefined : checker.getTypeFromTypeNode(declaration.type);
  const declaredIsShown =
    declaredType !== undefined &&
    (declaredType.id === present.id ||
      (optional && checker.getNonNullableType(declaredType).id === present.id));
  const shown = declaredIsShown ? declaredType : present;
  const shownText =
    declaredIsShown &&
    declaration?.type !== undefined &&
    declaration.getSourceFile().fileName === enclosing.getSourceFile().fileName
      ? writtenText(view, declaration.type)
      : typeText(view, shown, enclosing);
  return {
    label: `${rest ? '...' : ''}${writtenName(declaration, symbol)}${optional ? '?' : ''}: ${shownText}`,
    documentation:
      writtenParameterDocumentation(declaration) ||
      symbol.getDocumentationComment(checker) ||
      undefined,
    optional,
    rest,
  };
}

function documentationOf(view: ProgramView, signature: Signature): string | undefined {
  const declaration: Node | undefined = signature.declaration?.resolve(view.project);
  if (declaration === undefined) return undefined;
  const inherited = isMethodDeclaration(declaration)
    ? view.checker.getSymbolOfDeclaration(declaration)?.getDocumentationComment(view.checker)
    : undefined;
  if (inherited) return inherited;
  const text = getJSDocCommentsAndTags(declaration)
    .filter(isJSDoc)
    .map((doc) => getTextOfJSDocComment(doc.comment))
    .filter((part): part is string => part !== undefined && part !== '')
    .join('\n');
  return text || undefined;
}

export function candidateOf(
  view: ProgramView,
  signature: Signature,
  calleeName: string,
  enclosing: Node,
): SignatureCandidate {
  const { checker } = view;
  const parameters = signature
    .getParameters()
    .map((symbol) => parameterOf(view, symbol, enclosing));
  const typeParameters = signature
    .getTypeParameters()
    .map((parameter) => typeParameterText(view, parameter, enclosing));
  const generics = typeParameters.length === 0 ? '' : `<${typeParameters.join(', ')}>`;
  const returnType = typeText(view, checker.getReturnTypeOfSignature(signature), enclosing);
  return {
    signature,
    label: `${calleeName}${generics}(${parameters.map((p) => p.label).join(', ')}): ${returnType}`,
    documentation: documentationOf(view, signature),
    typeParameters,
    parameters,
  };
}
