import type { Node, TypeParameterDeclaration } from 'typescript/ast';
import {
  isClassDeclaration,
  isInterfaceDeclaration,
  isNewExpression,
  isTypeAliasDeclaration,
} from 'typescript/ast/is';
import { SignatureKind } from 'typescript/sync';
import { ambientDeclarationsOf } from '../hover/ambient-declarations.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';
import { ambientTypeArgumentHelp } from './ambient-type-help.js';
import type { TypeArgumentsAt } from './call-at.js';
import { candidateOf, typeParameterDeclarationText } from './candidate-labels.js';

function typeParametersDeclaredBy(
  view: ProgramView,
  called: Node,
):
  | { name: string; declarations: readonly TypeParameterDeclaration[]; documentation: string }
  | undefined {
  const symbol = view.checker.getSymbolAtLocation(called);
  if (symbol === undefined) return undefined;
  for (const handle of symbol.declarations) {
    const declaration: Node | undefined = handle.resolve(view.project);
    if (
      declaration !== undefined &&
      (isTypeAliasDeclaration(declaration) ||
        isInterfaceDeclaration(declaration) ||
        isClassDeclaration(declaration)) &&
      declaration.typeParameters !== undefined
    ) {
      return {
        name: symbol.name,
        declarations: declaration.typeParameters,
        documentation: symbol.getDocumentationComment(view.checker),
      };
    }
  }
  return undefined;
}

function genericCallHelp(
  view: ProgramView,
  list: TypeArgumentsAt,
): TypeshadeSignatureHelp | undefined {
  const { checker } = view;
  const kind = isNewExpression(list.owner) ? SignatureKind.Construct : SignatureKind.Call;
  const generic = checker
    .getSignaturesOfType(checker.getTypeAtLocation(list.called), kind)
    .filter((signature) => signature.getTypeParameters().length >= list.argumentCount);
  if (generic.length === 0) return undefined;
  const name = checker.getSymbolAtLocation(list.called)?.name ?? '';
  const candidates = generic.map((signature) => candidateOf(view, signature, name, list.owner));
  return {
    signatures: candidates.map((candidate) => ({
      label: candidate.label,
      documentation: candidate.documentation,
      parameters: candidate.typeParameters.map((label) => ({ label })),
    })),
    activeSignature: 0,
    activeParameter: list.argumentIndex,
  };
}

export function typeArgumentHelp(
  view: ProgramView,
  list: TypeArgumentsAt,
): TypeshadeSignatureHelp | undefined {
  const symbol = view.checker.getSymbolAtLocation(list.called);
  const ambient = symbol === undefined ? undefined : ambientDeclarationsOf(view, symbol);
  if (ambient !== undefined) return ambientTypeArgumentHelp(symbol!, ambient, list);
  const generic = genericCallHelp(view, list);
  if (generic !== undefined) return generic;
  const declared = typeParametersDeclaredBy(view, list.called);
  if (declared === undefined) return undefined;
  const labels = declared.declarations.map((declaration) =>
    typeParameterDeclarationText(view, declaration),
  );
  return {
    signatures: [
      {
        label: `${declared.name}<${labels.join(', ')}>`,
        documentation: declared.documentation || undefined,
        parameters: labels.map((label) => ({ label })),
      },
    ],
    activeSignature: 0,
    activeParameter: list.argumentIndex,
  };
}
