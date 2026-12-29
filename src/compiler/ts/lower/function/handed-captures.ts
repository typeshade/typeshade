import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { voidT } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type Binding, type LoweringScope } from '../../context.js';
import type { CaptureKey, FileFunctions } from '../../file-functions.js';
import { callersThis, noteCaptures, seeCaptures, thisKey } from '../capture-views.js';
import type { CaptureBinding } from '../local-functions/captures.js';
import { hiddenNames } from '../local-functions/hidden-names.js';
import { CallersObject } from '../this-owner.js';
import { keyName } from './capture-places.js';
import { SELF } from '../../receiver-name.js';

type Targets = readonly { readonly fn: FuncDecl }[];

export const handedPattern = (
  targets: Targets,
  keys: readonly CaptureKey[],
  keysOf: (fn: string) => readonly CaptureKey[],
): string =>
  targets
    .map((t) =>
      keysOf(t.fn.name)
        .map((k) => String(keys.indexOf(k)))
        .join(),
    )
    .join('/');

export function seenBy<T extends { readonly name: string }>(
  scope: LoweringScope,
  file: FileFunctions,
  copy: T,
  keys: readonly CaptureKey[],
): T {
  const caller = scope.owner();
  const own = callersThis(scope);
  const mine = keys.map((k) => (k === own ? thisKey(scope, own) : k));
  if (caller !== undefined) seeCaptures(file, caller.name, copy.name, mine);
  return copy;
}

export interface CopyView {
  readonly targets: Targets;
  readonly keysOf: (fn: string) => readonly CaptureKey[];
  readonly outer?: string;
}

export function noteCopy(
  scope: LoweringScope,
  file: FileFunctions,
  copy: FuncDecl,
  keys: readonly CaptureKey[],
  { targets, keysOf, outer }: CopyView,
): void {
  noteCaptures(file, copy.name, keys, scope, outer);
  seenBy(scope, file, copy, keys);
  for (const t of targets) seeCaptures(file, copy.name, t.fn.name, keysOf(t.fn.name));
}

export function memberHidden(
  own: readonly CaptureKey[],
  isStatic: boolean,
  params: FuncDecl['params'],
  callees: ReadonlyMap<string, FuncDecl>,
  holderOf: (k: CaptureKey) => Binding | undefined,
): {
  readonly hidden: FuncDecl['params'][number][];
  readonly captures: CaptureBinding[];
  readonly keyIn: (k: CaptureKey) => CaptureKey;
} {
  const callersObject = new CallersObject();
  const keyIn = (k: CaptureKey): CaptureKey =>
    k === THIS_CAPTURE && own.includes(k) ? callersObject : k;
  const hiddenName = hiddenNames(params, callees);
  const captures: CaptureBinding[] = [];
  const hidden = own.map((k): FuncDecl['params'][number] => {
    const type = holderOf(k)?.type ?? voidT;
    const name =
      k === THIS_CAPTURE && isStatic ? SELF : hiddenName(k === THIS_CAPTURE ? 'this_' : keyName(k));
    captures.push({
      key: keyIn(k),
      byName: false,
      binding: { kind: 'param', name, type, mutable: true },
    });
    return { name, type };
  });
  return { hidden, captures, keyIn };
}
