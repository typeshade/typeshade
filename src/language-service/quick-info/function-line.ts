import type { Signature } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { nameText, signatureText } from './display-text.js';
import { invokingCallOf, isConstructCall } from './invoking-call.js';
import { signaturesOf, signatureAtCall } from './signature-choice.js';
import type { Subject } from './subject.js';

export interface FunctionLine {
  readonly text: string;
  readonly signature: Signature | undefined;
}

function overloadsText(all: readonly Signature[]): string {
  return all.length > 1 ? ` (+${all.length - 1} overload${all.length === 2 ? '' : 's'})` : '';
}

function signatureOfNamedDeclaration(
  view: ProgramView,
  subject: Subject,
  all: readonly Signature[],
): Signature | undefined {
  const { declaration } = subject;
  if (!subject.named || declaration === undefined) return undefined;
  if (view.checker.isImplementationOfOverload(declaration)) return all[0];
  return view.checker.getSignatureFromDeclaration(declaration);
}

export function functionLine(view: ProgramView, subject: Subject, word: string): FunctionLine {
  const { node, symbol } = subject;
  const call = invokingCallOf(node);
  const construct = call !== undefined && isConstructCall(call);
  const type = view.checker.getTypeOfSymbolAtLocation(symbol, node);
  const all = signaturesOf(type, construct);
  const chosen = call === undefined ? undefined : signatureAtCall(view, call, type);
  const signature = chosen?.signature ?? signatureOfNamedDeclaration(view, subject, all) ?? all[0];
  const name = subject.aliasName ?? nameText(view, symbol, node);
  const head = `${word} ${name}`;
  return {
    text:
      signature === undefined
        ? head
        : `${head}${signatureText(view, signature, node)}${overloadsText(all)}`,
    signature,
  };
}
