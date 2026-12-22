import ts from 'typescript';
import type { FuncDecl } from '../../../../core/ir/nodes.js';
import { voidT } from '../../../../core/ir/types.js';
import { THIS_CAPTURE, type Binding, type LoweringScope } from '../../context.js';
import {
  callersThis,
  nestView,
  seeCaptures,
  thisKey,
  type CaptureKey,
  type FileFunctions,
} from '../../file-functions.js';
import type { CaptureBinding } from '../local-functions/captures.js';
import { keyName } from './capture-places.js';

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
  const mine = keys.map((k) => (k === callersThis(scope) ? thisKey(scope, k) : k));
  if (caller !== undefined) seeCaptures(file, caller.name, copy.name, mine);
  return copy;
}

export function seeTargets(
  file: FileFunctions,
  copy: string,
  targets: Targets,
  keysOf: (fn: string) => readonly CaptureKey[],
  outer?: string,
): void {
  if (outer !== undefined) nestView(file, copy, outer);
  for (const t of targets) seeCaptures(file, copy, t.fn.name, keysOf(t.fn.name));
}

export function memberHidden(
  own: readonly CaptureKey[],
  isStatic: boolean,
  taken: Set<string>,
  holderOf: (k: CaptureKey) => Binding | undefined,
): {
  readonly hidden: FuncDecl['params'][number][];
  readonly captures: CaptureBinding[];
  readonly keyIn: (k: CaptureKey) => CaptureKey;
} {
  const callersObject = ts.factory.createThis();
  const keyIn = (k: CaptureKey): CaptureKey =>
    k === THIS_CAPTURE && own.includes(k) ? callersObject : k;
  const captures: CaptureBinding[] = [];
  const hidden = own.map((k): FuncDecl['params'][number] => {
    const type = holderOf(k)?.type ?? voidT;
    const base = k === THIS_CAPTURE ? (isStatic ? 'self_' : 'this_') : keyName(k);
    let name = base;
    for (let n = 1; taken.has(name); n++) name = `${base}_${String(n)}`;
    taken.add(name);
    captures.push({
      key: keyIn(k),
      byName: false,
      binding: { kind: 'param', name, type, mutable: true },
    });
    return { name, type };
  });
  return { hidden, captures, keyIn };
}
