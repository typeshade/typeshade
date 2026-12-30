import type { Node } from 'typescript/ast';
import type { FuncDecl } from '../../../core/ir/nodes.js';
import type { LoweringScope } from '../context.js';
import type { CaptureKey, FileFunctions } from '../file-functions.js';
import { inBody } from '../source-file/body-notes.js';
import { CallersObject, isThisOwner, thisOwnerOf, type ThisOwner } from './this-owner.js';

const thisOwners = new WeakMap<FileFunctions, Map<string, ThisOwner | CallersObject>>();

export const thisOwnerOfCaptures = (
  file: FileFunctions,
  fn: string,
): ThisOwner | CallersObject | undefined => thisOwners.get(file)?.get(fn);

export function noteThisOwner(
  file: FileFunctions,
  fn: string,
  at: Node | CallersObject | undefined,
): void {
  const owner = at instanceof CallersObject ? at : thisOwnerOf(at);
  if (owner === undefined) return;
  const mine = thisOwners.get(file) ?? new Map<string, ThisOwner | CallersObject>();
  thisOwners.set(file, mine.set(fn, owner));
}

export function noteCaptures(
  file: FileFunctions,
  fn: string,
  keys: readonly CaptureKey[],
  scope: LoweringScope,
  outer?: string,
): void {
  if (outer !== undefined) nestView(file, fn, outer);
  if (keys.length === 0) return;
  file.captures.set(fn, keys);
  noteThisOwner(file, fn, scope.ownerNode());
}

export function copyCaptures(file: FileFunctions, from: string, to: string): void {
  nestView(file, to, from);
  const keys = file.captures.get(from);
  if (keys === undefined) return;
  file.captures.set(to, keys);
  noteThisOwner(file, to, thisOwnerOfCaptures(file, from));
}

interface View {
  outer?: string;
  readonly seen: Map<string, readonly CaptureKey[]>;
}

const views = new WeakMap<FileFunctions, Map<string, View>>();

function viewOf(file: FileFunctions, within: string): View {
  const all = views.get(file) ?? new Map<string, View>();
  views.set(file, all);
  const view = all.get(within) ?? { seen: new Map() };
  all.set(within, view);
  return view;
}

export function seeCaptures(
  file: FileFunctions,
  within: string,
  fn: string,
  keys: readonly CaptureKey[],
): void {
  viewOf(file, within).seen.set(fn, keys);
}

export function nestView(file: FileFunctions, inner: string, outer: string): void {
  if (inner !== outer) viewOf(file, inner).outer = outer;
}

function bodiesAround(file: FileFunctions, within: string): readonly string[] {
  const outer = viewOf(file, within).outer;
  return outer === undefined ? [] : [outer, ...bodiesAround(file, outer)];
}

export const inBodyOf = <T>(file: FileFunctions, fn: FuncDecl, lower: () => T): T =>
  inBody(fn.name, bodiesAround(file, fn.name), lower);

export function viewedCaptures(
  file: FileFunctions,
  within: string | undefined,
  fn: string,
): readonly CaptureKey[] | undefined {
  for (let at = within; at !== undefined; at = viewOf(file, at).outer) {
    const keys = viewOf(file, at).seen.get(fn);
    if (keys !== undefined) return keys;
  }
  return undefined;
}

export function builtFor(
  scope: LoweringScope,
  file: FileFunctions,
  fn: FuncDecl | undefined,
  keys: readonly CaptureKey[],
): FuncDecl | undefined {
  const caller = scope.owner();
  if (fn !== undefined && caller !== undefined) seeCaptures(file, caller.name, fn.name, keys);
  return fn;
}

export const callersThis = (scope: LoweringScope): ThisOwner | undefined =>
  thisOwnerOf(scope.ownerNode());

export function thisKey(
  scope: LoweringScope,
  owner: ThisOwner | CallersObject | undefined,
): CaptureKey {
  if (owner === undefined) return 'this';
  if (scope.bindingOfDeclaration(owner) !== undefined) return owner;
  const caller = callersThis(scope);
  return caller === undefined || caller === owner ? 'this' : owner;
}

export const keyAt = (scope: LoweringScope, key: CaptureKey): CaptureKey =>
  isThisOwner(key) ? thisKey(scope, key) : key;

export function receiverFirst(keys: readonly CaptureKey[], ownThis?: ThisOwner): CaptureKey[] {
  const isReceiver = (k: CaptureKey): boolean => k === 'this' || k === ownThis;
  return [...new Set([...keys.filter(isReceiver), ...keys])];
}

export function capturesBeside(
  scope: LoweringScope,
  ownThis: ThisOwner | undefined,
): (fn: string) => readonly CaptureKey[] {
  const caller = callersThis(scope);
  return (fn) => {
    const keys = scope.capturesOf(fn);
    return caller === undefined || caller === ownThis
      ? keys
      : keys.map((k) => (k === 'this' ? caller : k));
  };
}

export function capturesIn(
  scope: LoweringScope,
  fn: string,
  file: FileFunctions,
): readonly CaptureKey[] {
  const viewed = viewedCaptures(file, scope.owner()?.name, fn);
  if (viewed !== undefined) return viewed;
  const caller = callersThis(scope);
  return (file.captures.get(fn) ?? []).map((k) => {
    if (k === 'this') return thisKey(scope, thisOwnerOfCaptures(file, fn));
    return k === caller ? 'this' : k;
  });
}
