import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { voidT } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { capturedName, type CaptureBinding } from '../local-functions/captures.js';
import { hiddenNames } from '../local-functions/hidden-names.js';
import { shiftParamDefaults } from '../param-defaults.js';
import { SELF } from '../../receiver-name.js';

export function withHandedCaptures(
  own: readonly CaptureKey[],
  targets: readonly { readonly fn: FuncDecl }[],
  keysOf: (fn: string) => readonly CaptureKey[],
): CaptureKey[] {
  const keys = [...own];
  for (const t of targets) {
    for (const k of keysOf(t.fn.name)) {
      if (keys.includes(k)) continue;
      if (k === THIS_CAPTURE) keys.unshift(k);
      else keys.push(k);
    }
  }
  return keys;
}

export function takeHiddenCaptures(
  keys: readonly CaptureKey[],
  stub: FuncDecl,
  scope: LoweringScope,
): CaptureBinding[] {
  const hiddenName = hiddenNames(stub.params, scope.calleeTable());
  const captures: CaptureBinding[] = [];
  const hidden = keys.map((k): FuncDecl['params'][number] => {
    const held =
      scope.bindingOfDeclaration(k) ?? (k === THIS_CAPTURE ? scope.resolve('this') : undefined);
    const type = held?.type ?? voidT;
    const pname = k === THIS_CAPTURE ? SELF : hiddenName(capturedName(k));
    captures.push({
      key: k,
      byName: false,
      binding: { kind: 'param', name: pname, type, mutable: true },
    });
    return { name: pname, type };
  });
  (stub as { params: FuncDecl['params'] }).params = [...hidden, ...stub.params];
  shiftParamDefaults(stub, hidden.length);
  return captures;
}
