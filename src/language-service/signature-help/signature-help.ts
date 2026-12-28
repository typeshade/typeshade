import type { Node } from 'typescript/ast';
import { SyntaxKind } from 'typescript/ast';
import {
  isCallExpression,
  isDecorator,
  isIdentifier,
  isNewExpression,
  isPropertyAccessExpression,
} from 'typescript/ast/is';
import { SignatureKind } from 'typescript/sync';
import { normalizeSourcePath } from '../../compiler/ts/specifier.js';
import { STAGE_CALLEES } from '../../compiler/ts/stage-call.js';
import { genericCallAt, genericSignature, type GenericCall } from '../hover/generic-call.js';
import { siteKey } from '../references/symbol-references.js';
import { isRefusedCall } from '../hover/call-types.js';
import { parameterText } from '../hover/forms.js';
import type { DocumentAnalysisEntry } from '../service/document-analyses.js';
import type { ProgramView } from '../session/program-view.js';
import type { TypeshadeSignatureHelp } from '../types.js';
import { activeSignatureIndex } from './active-signature.js';
import { builtinSignatureHelp } from './builtin-help.js';
import { attributeCallName, attributeSignatureHelp } from './decorator-help.js';
import { argumentListAt, type ArgumentsAt, type Invocation } from './call-at.js';
import { candidateOf, type SignatureCandidate } from './candidate-labels.js';
import { contextualHelp } from './contextual-help.js';
import { typeArgumentHelp } from './type-help.js';

function calleeNameNode(invocation: Invocation): Node {
  const callee = invocation.expression;
  return isPropertyAccessExpression(callee) ? callee.name : callee;
}

function isStageCall(view: ProgramView, invocation: Invocation): boolean {
  const callee = invocation.expression;
  if (
    !isIdentifier(callee) ||
    !(STAGE_CALLEES as readonly string[]).includes(callee.text) ||
    isDecorator(invocation.parent)
  ) {
    return false;
  }
  const symbol = view.checker.getSymbolAtLocation(callee);
  const sourceFile = invocation.getSourceFile();
  return !(symbol?.declarations ?? []).some(
    (handle) => handle.resolve(view.project)?.getSourceFile() === sourceFile,
  );
}

function helpFrom(
  candidates: readonly SignatureCandidate[],
  active: number,
  argumentIndex: number,
): TypeshadeSignatureHelp {
  const selected = candidates[active]!;
  const lastParameter = selected.parameters.length - 1;
  const restIndex = selected.parameters.findIndex((parameter) => parameter.rest);
  return {
    signatures: candidates.map(({ label, documentation, parameters }) => ({
      label,
      documentation,
      parameters: parameters.map((parameter) => ({
        label: parameter.label,
        documentation: parameter.documentation,
      })),
    })),
    activeSignature: active,
    activeParameter:
      restIndex === -1
        ? argumentIndex
        : restIndex < lastParameter
          ? selected.parameters.length
          : Math.min(argumentIndex, lastParameter),
  };
}

function instantiated(
  view: ProgramView,
  candidate: SignatureCandidate,
  name: string,
  found: GenericCall,
): SignatureCandidate {
  const declaration = candidate.signature.declaration?.resolve(view.project);
  if (declaration === undefined || siteKey(declaration) !== siteKey(found.declaration)) {
    return candidate;
  }
  return {
    ...candidate,
    label: `${name}${genericSignature(found)}`,
    parameters: candidate.parameters.map((parameter, i) => ({
      ...parameter,
      label:
        found.parameters[i] === undefined ? parameter.label : parameterText(found.parameters[i]!),
    })),
  };
}

function argumentHelp(
  view: ProgramView,
  list: ArgumentsAt,
  uri: string,
  entry: DocumentAnalysisEntry | undefined,
): TypeshadeSignatureHelp | undefined {
  const { invocation, argumentIndex, argumentCount } = list;
  const analysis = entry?.analysis;
  if (isStageCall(view, invocation)) return undefined;
  if (isCallExpression(invocation)) {
    const attribute = attributeCallName(view, invocation);
    if (attribute !== undefined) {
      return attributeSignatureHelp(view, invocation, attribute, argumentIndex);
    }
  }
  const { checker } = view;
  const declared = checker.getSignaturesOfType(
    checker.getTypeAtLocation(invocation.expression),
    isNewExpression(invocation) || invocation.expression.kind === SyntaxKind.SuperKeyword
      ? SignatureKind.Construct
      : SignatureKind.Call,
  );
  if (declared.length === 0) return undefined;
  const resolved = checker.getResolvedSignature(invocation);
  const resolvedTarget = (resolved.getTarget() ?? resolved).id;
  const callee = checker.getSymbolAtLocation(calleeNameNode(invocation));
  const name = callee?.name ?? '';
  const refused =
    entry !== undefined &&
    isCallExpression(invocation) &&
    isRefusedCall(entry.analysis, invocation.getSourceFile(), normalizeSourcePath(uri), invocation);
  const candidates = () =>
    declared.map((signature) =>
      candidateOf(
        view,
        !refused && signature.id === resolvedTarget ? resolved : signature,
        name,
        invocation,
      ),
    );
  const builtin =
    callee === undefined ||
    analysis === undefined ||
    !isCallExpression(invocation) ||
    isDecorator(invocation.parent)
      ? undefined
      : builtinSignatureHelp(view, invocation.getSourceFile(), analysis, {
          call: invocation,
          symbol: callee,
          argumentIndex,
          argumentCount,
          refused,
          selectedIndex: () => activeSignatureIndex(candidates(), resolved, argumentCount),
        });
  if (builtin !== undefined) return builtin;
  const generic =
    entry === undefined || !isCallExpression(invocation)
      ? undefined
      : genericCallAt(
          {
            view,
            sourceFile: invocation.getSourceFile(),
            analysis: entry.analysis,
            uri: normalizeSourcePath(uri),
            tree: entry.tree,
          },
          invocation,
        );
  const found = candidates();
  const all =
    generic === undefined
      ? found
      : found.map((candidate) => instantiated(view, candidate, name, generic));
  return helpFrom(all, activeSignatureIndex(all, resolved, argumentCount), argumentIndex);
}

export function getSignatureHelp(
  view: ProgramView,
  uri: string,
  offset: number,
  entry?: DocumentAnalysisEntry,
): TypeshadeSignatureHelp | undefined {
  const sourceFile = view.sourceFile(uri);
  const list = sourceFile === undefined ? undefined : argumentListAt(sourceFile, offset);
  if (list === undefined) return undefined;
  if (list.kind === 'typeArguments') return typeArgumentHelp(view, list);
  if (list.kind === 'contextual') return contextualHelp(view, list);
  return argumentHelp(view, list, uri, entry);
}
