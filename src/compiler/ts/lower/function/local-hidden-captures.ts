import ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { TS_CODES } from '../../codes.js';
import { THIS_CAPTURE, writeRules, type Binding, type LoweringScope } from '../../context.js';
import type { TsCompilerDiagnostic } from '../../diagnostic.js';
import type { CaptureKey } from '../../file-functions.js';
import { variableRefused } from '../../refused-names.js';
import type { Receiver } from '../class-methods/model.js';
import { capturedName, type CaptureBinding } from '../local-functions/captures.js';
import { pushDiag } from '../push-diag.js';

export interface HiddenCaptureRequest {
  readonly keys: readonly CaptureKey[];
  readonly mine: readonly CaptureKey[];
  readonly stub: FuncDecl;
  readonly localName: string;
  readonly owner: FuncDecl;
  readonly node: ts.CallExpression;
  readonly sourceFile: ts.SourceFile;
  readonly scope: LoweringScope;
  readonly superMethods: ReadonlyMap<string, string> | undefined;
  readonly refusals: readonly TsCompilerDiagnostic[];
  readonly diagnostics: TsCompilerDiagnostic[];
}

export const thisWhereCalled = (scope: LoweringScope): Binding | undefined =>
  scope.bindingOfDeclaration(THIS_CAPTURE) ?? scope.resolve('this');

export function bindHiddenCaptures(request: HiddenCaptureRequest):
  | {
      readonly hidden: FuncDecl['params'][number][];
      readonly captures: CaptureBinding[];
      readonly receiver: Receiver | undefined;
    }
  | undefined {
  const { keys, mine, stub, localName, owner, node, sourceFile, scope, refusals, diagnostics } =
    request;
  const superMethods = request.superMethods ?? scope.superMethods();
  const keyName = (k: CaptureKey): string => (k === THIS_CAPTURE ? 'this' : capturedName(k));
  const taken = new Set(stub.params.map((p) => p.name));
  taken.add('self_');
  const captures: CaptureBinding[] = [];
  let receiver: Receiver | undefined;
  const hidden: FuncDecl['params'][number][] = [];
  for (const k of keys) {
    const held = k === THIS_CAPTURE ? thisWhereCalled(scope) : scope.bindingOfDeclaration(k);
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
        `"${localName}" reads "${keyName(k)}", which is not declared yet where ` +
          `"${localName}" is called: a let or a const is not there before its declaration, ` +
          `and TypeScript throws. Call "${localName}" after "${keyName(k)}" is declared.`,
        TS_CODES.UNKNOWN_NAME,
      );
      return undefined;
    }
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
        shown: owner.name,
        ...(superMethods !== undefined ? { superMethods } : {}),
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
