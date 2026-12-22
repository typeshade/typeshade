import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { voidT } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { capturedName, type CaptureBinding } from '../local-functions/captures.js';
import { shiftParamDefaults } from '../param-defaults.js';

export function takeHiddenCaptures(
  targets: readonly { readonly fn: FuncDecl }[],
  stub: FuncDecl,
  known: ReadonlyMap<string, readonly CaptureKey[]>,
  scope: LoweringScope,
): {
  readonly keys: CaptureKey[];
  readonly captures: CaptureBinding[];
} {
  const keys: CaptureKey[] = [];
  for (const t of targets) {
    for (const k of known.get(t.fn.name) ?? []) {
      if (keys.includes(k)) continue;
      if (k === THIS_CAPTURE) keys.unshift(k);
      else keys.push(k);
    }
  }
  const taken = new Set(stub.params.map((p) => p.name));
  taken.add('self_');
  const captures: CaptureBinding[] = [];
  const hidden = keys.map((k): FuncDecl['params'][number] => {
    const held =
      scope.bindingOfDeclaration(k) ?? (k === THIS_CAPTURE ? scope.resolve('this') : undefined);
    const type = held?.type ?? voidT;
    let pname = 'self_';
    if (k !== THIS_CAPTURE) {
      const base = capturedName(k);
      pname = base;
      for (let n = 1; taken.has(pname); n++) pname = `${base}_${String(n)}`;
      taken.add(pname);
    }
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
