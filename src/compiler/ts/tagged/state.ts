import type ts from 'typescript';

const tagged = new WeakMap<ts.SourceFile, Set<string>>();
const wanted = new WeakMap<ts.SourceFile, Set<string>>();

export interface LostFrom {
  readonly from: string;
  readonly down: boolean;
}

const lostFrom = new WeakMap<ts.SourceFile, Map<string, LostFrom>>();

export const isTaggedBase = (sourceFile: ts.SourceFile, name: string): boolean =>
  tagged.get(sourceFile)?.has(name) === true;

export function markTagged(sourceFile: ts.SourceFile, name: string): void {
  const known = tagged.get(sourceFile) ?? new Set<string>();
  known.add(name);
  tagged.set(sourceFile, known);
}

export function wantTag(sourceFile: ts.SourceFile, name: string): void {
  if (isTaggedBase(sourceFile, name)) return;
  const names = wanted.get(sourceFile) ?? new Set<string>();
  names.add(name);
  wanted.set(sourceFile, names);
}

export function wantTagForLost(sourceFile: ts.SourceFile, name: string, from: LostFrom): void {
  const steps = lostFrom.get(sourceFile) ?? new Map<string, LostFrom>();
  steps.set(name, from);
  lostFrom.set(sourceFile, steps);
  wantTag(sourceFile, name);
}

export const typedBeforeTag = (sourceFile: ts.SourceFile, name: string): LostFrom | undefined =>
  lostFrom.get(sourceFile)?.get(name);

export function settleTags(sourceFile: ts.SourceFile): boolean {
  const names = wanted.get(sourceFile);
  wanted.delete(sourceFile);
  if (names === undefined || names.size === 0) return false;
  const known = tagged.get(sourceFile) ?? new Set<string>();
  for (const n of names) known.add(n);
  tagged.set(sourceFile, known);
  return true;
}

export function resetTags(sourceFile: ts.SourceFile): void {
  tagged.delete(sourceFile);
  wanted.delete(sourceFile);
  lostFrom.delete(sourceFile);
}
