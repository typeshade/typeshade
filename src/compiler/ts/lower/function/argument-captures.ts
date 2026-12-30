import type { Node, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { capturedFactsOf } from '../../binding-model.js';
import { THIS_CAPTURE, writeRules, type CaptureKey, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import type { Receiver } from '../class-methods/model.js';
import { capturedName, unheldThis, type CaptureBinding } from '../local-functions/captures.js';
import { ofAnotherFunction, unheldCaptureSentence } from '../local-functions/captured-later.js';
import { isOuterThis } from '../this-owner.js';
import { hiddenNames } from '../local-functions/hidden-names.js';
import { pushDiag } from '../push-diag.js';
import { SELF } from '../../receiver-name.js';

type Param = FuncDecl['params'][number];

export interface ArgumentCaptures {
  readonly hidden: readonly Param[];
  readonly captures: readonly CaptureBinding[];
  readonly receiver: Receiver | undefined;
}

export function argumentCaptures(
  keys: readonly CaptureKey[],
  params: readonly Param[],
  ownerName: string,
  scope: LoweringScope,
): ArgumentCaptures | { readonly unbound: CaptureKey } {
  const hiddenName = hiddenNames(params, scope.calleeTable());
  const captures: CaptureBinding[] = [];
  let receiver: Receiver | undefined;
  const hidden: Param[] = [];
  for (const k of keys) {
    const held =
      k === THIS_CAPTURE
        ? (scope.bindingOfDeclaration(k) ?? scope.resolve('this'))
        : scope.bindingOfDeclaration(k);
    if (held === undefined) return { unbound: k };
    if (k === THIS_CAPTURE) {
      hidden.unshift({
        name: SELF,
        type: held.type,
        ...(held.mutable ? { mode: 'inout' as const } : {}),
      });
      receiver = {
        type: held.type,
        mode: held.mutable ? 'inout' : 'param',
        fieldInits: [],
        shown: ownerName,
        ...(scope.superMethods() !== undefined ? { superMethods: scope.superMethods() } : {}),
      };
      continue;
    }
    const base = capturedName(k);
    const pname = hiddenName(base);
    const param: Param = { name: pname, type: held.type };
    hidden.push(param);
    const of = writeRules(held);
    captures.push({
      key: k,
      byName: true,
      binding: {
        kind: 'param',
        name: base,
        type: held.type,
        ...capturedFactsOf(of),
        irName: pname,
        capture: {
          of,
          byRef: () => {
            (param as { mode?: 'inout' }).mode = 'inout';
          },
        },
      },
    });
  }
  return { hidden, captures, receiver };
}

export function refuseUnboundCapture(
  unbound: string | CaptureKey,
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  if (unbound === THIS_CAPTURE || (typeof unbound !== 'string' && isOuterThis(unbound))) {
    const sentence = unheldThis('The function written here');
    pushDiag(diagnostics, sourceFile, at, sentence, TS_CODES.UNKNOWN_NAME);
    return;
  }
  const shownName = typeof unbound === 'string' ? unbound : capturedName(unbound);
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    typeof unbound !== 'string' && ofAnotherFunction(unbound, at)
      ? unheldCaptureSentence('The function written here', shownName)
      : `The function written here reads "${shownName}", which is not declared yet where it ` +
          `runs: a let or a const is not there before its declaration, and TypeScript ` +
          `throws. Declare "${shownName}" above this call.`,
    TS_CODES.UNKNOWN_NAME,
  );
}
