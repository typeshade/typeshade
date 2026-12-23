import type { SourceFile } from 'typescript/ast';
import { fileRunTable } from '../source-file/run-state.js';

const tagged = fileRunTable<Set<string>>();
const wanted = fileRunTable<Set<string>>();

export interface LostFrom {
  readonly from: string;
  readonly down: boolean;
}

const lostFrom = fileRunTable<Map<string, LostFrom>>();

export const isTaggedBase = (sourceFile: SourceFile, name: string): boolean =>
  tagged.get(sourceFile)?.has(name) === true;

export function markTagged(sourceFile: SourceFile, name: string): void {
  const known = tagged.get(sourceFile) ?? new Set<string>();
  known.add(name);
  tagged.set(sourceFile, known);
}

export function wantTag(sourceFile: SourceFile, name: string): void {
  if (isTaggedBase(sourceFile, name)) return;
  const names = wanted.get(sourceFile) ?? new Set<string>();
  names.add(name);
  wanted.set(sourceFile, names);
}

export function wantTagForLost(sourceFile: SourceFile, name: string, from: LostFrom): void {
  const steps = lostFrom.get(sourceFile) ?? new Map<string, LostFrom>();
  steps.set(name, from);
  lostFrom.set(sourceFile, steps);
  wantTag(sourceFile, name);
}

export const typedBeforeTag = (sourceFile: SourceFile, name: string): LostFrom | undefined =>
  lostFrom.get(sourceFile)?.get(name);

export function settleTags(sourceFile: SourceFile): boolean {
  const names = wanted.get(sourceFile);
  wanted.delete(sourceFile);
  if (names === undefined || names.size === 0) return false;
  const known = tagged.get(sourceFile) ?? new Set<string>();
  for (const n of names) known.add(n);
  tagged.set(sourceFile, known);
  return true;
}

export function resetTags(sourceFile: SourceFile): void {
  tagged.delete(sourceFile);
  wanted.delete(sourceFile);
  lostFrom.delete(sourceFile);
}
