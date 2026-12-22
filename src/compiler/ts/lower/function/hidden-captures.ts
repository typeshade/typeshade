import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { voidT } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type LoweringScope } from '../../context.js';
import type { CaptureKey } from '../../file-functions.js';
import { capturedName, type CaptureBinding } from '../local-functions/captures.js';

export function handedKeys(
  targets: readonly { readonly fn: FuncDecl }[],
  scope: LoweringScope,
): CaptureKey[] {
  const keys: CaptureKey[] = [];
  for (const t of targets) {
    for (const k of scope.capturesOf(t.fn.name)) {
      if (keys.includes(k)) continue;
      if (k === THIS_CAPTURE) keys.unshift(k);
      else keys.push(k);
    }
  }
  return keys;
}

export function hiddenCaptures(
  keys: readonly CaptureKey[],
  stub: FuncDecl,
  scope: LoweringScope,
): {
  readonly captures: CaptureBinding[];
  readonly hidden: FuncDecl['params'][number][];
} {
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
  return { captures, hidden };
}
