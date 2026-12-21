import type { CallExpression, NewExpression } from 'typescript/ast';
import type { Signature, Type } from 'typescript/sync';
import type { ProgramView } from '../session/program-view.js';
import { isConstructCall } from './invoking-call.js';

export interface ChosenSignature {
  readonly signature: Signature;
  readonly all: readonly Signature[];
}

export function overloadsText(all: readonly Signature[]): string {
  return all.length > 1 ? ` (+${all.length - 1} overload${all.length === 2 ? '' : 's'})` : '';
}

export function signaturesOf(type: Type, construct: boolean): readonly Signature[] {
  const base = type.getNonNullableType();
  return construct ? base.getConstructSignatures() : base.getCallSignatures();
}

export function signatureAtCall(
  view: ProgramView,
  call: CallExpression | NewExpression,
  type: Type,
): ChosenSignature | undefined {
  const all = signaturesOf(type, isConstructCall(call));
  const resolved = view.checker.getResolvedSignature(call);
  if (all.length === 0) return undefined;
  const matches =
    resolved !== undefined && all.some((s) => s.id === resolved.id || s.id === resolved.target);
  return { signature: matches ? resolved! : all[0]!, all };
}
