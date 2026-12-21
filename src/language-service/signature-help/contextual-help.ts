import { InternalSymbolName } from 'typescript/ast';
import { SignatureKind } from 'typescript/sync';
import { isFunctionTypeNode, isParameterDeclaration } from 'typescript/ast/is';
import type { Symbol } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';
import type { ContextualParametersAt } from './call-at.js';
import { candidateOf } from './candidate-labels.js';

function namedAfterParameter(view: ProgramView, symbol: Symbol): Symbol {
  if (symbol.name !== InternalSymbolName.Type) return symbol;
  for (const handle of symbol.declarations) {
    const declaration = handle.resolve(view.project);
    if (
      declaration !== undefined &&
      isFunctionTypeNode(declaration) &&
      isParameterDeclaration(declaration.parent)
    ) {
      return view.checker.getSymbolOfDeclaration(declaration.parent) ?? symbol;
    }
  }
  return symbol;
}

export function contextualHelp(
  view: ProgramView,
  list: ContextualParametersAt,
): TypeshadeSignatureHelp | undefined {
  const { checker } = view;
  const contextualType = checker.getContextualType(list.function);
  if (contextualType === undefined) return undefined;
  const signatures = checker.getSignaturesOfType(contextualType, SignatureKind.Call);
  if (signatures.length !== 1) return undefined;
  const symbol = contextualType.getSymbol();
  const name = symbol === undefined ? '' : namedAfterParameter(view, symbol).name;
  const candidate = candidateOf(view, signatures[0]!, name, list.function);
  return {
    signatures: [
      {
        label: candidate.label,
        documentation: candidate.documentation,
        parameters: candidate.parameters.map(({ label, documentation }) => ({
          label,
          documentation,
        })),
      },
    ],
    activeSignature: 0,
    activeParameter: list.argumentIndex,
  };
}
