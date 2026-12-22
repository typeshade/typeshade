import type { Node, SourceFile } from 'typescript/ast';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { THIS_CAPTURE, writeRules, type CaptureKey, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { TS_CODES } from '../../codes.js';
import type { Receiver } from '../class-methods/model.js';
import { capturedName, type CaptureBinding } from '../local-functions/captures.js';
import { pushDiag } from '../push-diag.js';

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
): ArgumentCaptures | { readonly unbound: string } {
  const taken = new Set(params.map((p) => p.name));
  taken.add('self_');
  const captures: CaptureBinding[] = [];
  let receiver: Receiver | undefined;
  const hidden: Param[] = [];
  for (const k of keys) {
    const held =
      k === THIS_CAPTURE
        ? (scope.bindingOfDeclaration(k) ?? scope.resolve('this'))
        : scope.bindingOfDeclaration(k);
    if (held === undefined) return { unbound: k === THIS_CAPTURE ? 'this' : capturedName(k) };
    if (k === THIS_CAPTURE) {
      hidden.unshift({
        name: 'self_',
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
    let pname = base;
    for (let n = 1; taken.has(pname); n++) pname = `${base}_${String(n)}`;
    taken.add(pname);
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
        mutable: of.mutable,
        ...(of.constValue !== undefined ? { constValue: of.constValue } : {}),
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
  shownName: string,
  at: Node,
  sourceFile: SourceFile,
  diagnostics: TsCompilerDiagnostic[],
): void {
  pushDiag(
    diagnostics,
    sourceFile,
    at,
    `The function written here reads "${shownName}", which is not declared yet where it ` +
      `runs: a let or a const is not there before its declaration, and TypeScript ` +
      `throws. Declare "${shownName}" above this call.`,
    TS_CODES.UNKNOWN_NAME,
  );
}
