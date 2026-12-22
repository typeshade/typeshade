import ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import { capturedFactsOf } from '../../binding-model.js';
import { THIS_CAPTURE, writeRules, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import { callersThis, type CaptureKey } from '../../file-functions.js';
import { isOuterThis, readsByName, thisOwnerOf } from '../closures.js';
import type { LocalFunction } from '../local-functions/model.js';
import { variableRefused } from '../../refused-names.js';
import type { Receiver } from '../class-methods/model.js';
import { capturedName, unheldThis, type CaptureBinding } from '../local-functions/captures.js';
import { pushDiag } from '../push-diag.js';

export interface HiddenCaptureRequest {
  readonly keys: readonly CaptureKey[];
  readonly mine: readonly CaptureKey[];
  readonly stub: FuncDecl;
  readonly fn: Pick<LocalFunction, 'localName' | 'node'>;
  readonly owner: FuncDecl;
  readonly node: ts.CallExpression;
  readonly sourceFile: ts.SourceFile;
  readonly scope: LoweringScope;
  readonly refusals: readonly TsCompilerDiagnostic[];
  readonly diagnostics: TsCompilerDiagnostic[];
}

export function bindHiddenCaptures(request: HiddenCaptureRequest):
  | {
      readonly hidden: FuncDecl['params'][number][];
      readonly captures: CaptureBinding[];
      readonly receiver: Receiver | undefined;
    }
  | undefined {
  const { keys, mine, stub, fn, owner, node, sourceFile, scope, refusals, diagnostics } = request;
  const keyName = (k: CaptureKey): string => (k === THIS_CAPTURE ? 'this' : capturedName(k));
  const taken = new Set(stub.params.map((p) => p.name));
  taken.add('self_');
  const ownThis = thisOwnerOf(fn.node);
  const captures: CaptureBinding[] = [];
  let receiver: Receiver | undefined;
  const hidden: FuncDecl['params'][number][] = [];
  for (const k of keys) {
    const held =
      k === THIS_CAPTURE || k === callersThis(scope)
        ? (scope.bindingOfDeclaration(THIS_CAPTURE) ?? scope.resolve('this'))
        : scope.bindingOfDeclaration(k);
    if (held === undefined) {
      if (
        k !== THIS_CAPTURE &&
        k.getSourceFile() === sourceFile &&
        k.end <= node.pos &&
        variableRefused(k, sourceFile, refusals)
      )
        return undefined;
      pushDiag(
        diagnostics,
        sourceFile,
        node,
        k !== THIS_CAPTURE && isOuterThis(k)
          ? unheldThis(fn.localName)
          : `"${fn.localName}" reads "${keyName(k)}", which is not declared yet where ` +
              `"${fn.localName}" is called: a let or a const is not there before its declaration, ` +
              `and TypeScript throws. Call "${fn.localName}" after "${keyName(k)}" is declared.`,
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
    if (k === THIS_CAPTURE || k === ownThis) {
      hidden.unshift({
        name: 'self_',
        type: held.type,
        ...(held.mutable ? { mode: 'inout' as const } : {}),
      });
      receiver = {
        type: held.type,
        mode: held.mutable ? 'inout' : 'param',
        fieldInits: [],
        shown: owner.name,
        ...(scope.superMethods() !== undefined ? { superMethods: scope.superMethods() } : {}),
      };
      continue;
    }
    const base = capturedName(k);
    let pname = base;
    for (let n = 1; taken.has(pname); n++) pname = `${base}_${String(n)}`;
    taken.add(pname);
    const param: FuncDecl['params'][number] = { name: pname, type: held.type };
    hidden.push(param);
    if (!mine.includes(k)) {
      captures.push({
        key: k,
        byName: false,
        binding: { kind: 'param', name: pname, type: held.type, mutable: true },
      });
      continue;
    }
    const of = writeRules(held);
    captures.push({
      key: k,
      byName: readsByName(fn.node, k),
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
