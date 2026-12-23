import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { voidT } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { capturedName, type CaptureBinding } from '../local-functions/captures.js';
import { hiddenNames } from '../local-functions/hidden-names.js';
import { shiftParamDefaults } from '../param-defaults.js';

export function withHandedCaptures(
  own: readonly CaptureKey[],
  targets: readonly { readonly fn: FuncDecl }[],
  known: ReadonlyMap<string, readonly CaptureKey[]>,
): CaptureKey[] {
  const keys = [...own];
  for (const t of targets) {
    for (const k of known.get(t.fn.name) ?? []) {
      if (keys.includes(k)) continue;
      if (k === THIS_CAPTURE) keys.unshift(k);
      else keys.push(k);
    }
  }
  return keys;
}

export function takeHiddenCaptures(
  targets: readonly { readonly fn: FuncDecl }[],
  stub: FuncDecl,
  known: ReadonlyMap<string, readonly CaptureKey[]>,
  scope: LoweringScope,
): {
  readonly keys: CaptureKey[];
  readonly captures: CaptureBinding[];
} {
  const keys = withHandedCaptures([], targets, known);
  const hiddenName = hiddenNames(stub.params, scope.calleeTable());
  const captures: CaptureBinding[] = [];
  const hidden = keys.map((k): FuncDecl['params'][number] => {
    const held =
      scope.bindingOfDeclaration(k) ?? (k === THIS_CAPTURE ? scope.resolve('this') : undefined);
    const type = held?.type ?? voidT;
    const pname = k === THIS_CAPTURE ? 'self_' : hiddenName(capturedName(k));
    captures.push({
      key: k,
      byName: false,
      binding: { kind: 'param', name: pname, type, mutable: true },
    });
    return { name: pname, type };
  });
  (stub as { params: FuncDecl['params'] }).params = [...hidden, ...stub.params];
  shiftParamDefaults(stub, hidden.length);
  return { keys, captures };
}
