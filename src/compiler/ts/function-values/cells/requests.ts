// Implements: Rule 8.17, Rule 8.18 (docs/language-design.md; traced in reqs/).
import type { Node, SourceFile } from 'typescript/ast';
import type { ShaderType } from '../../../../core/ir/types.js';
import { fileRunTable } from '../../source-file/run-state.js';

export const LITERAL_METHOD: unique symbol = Symbol('a method of an object literal');

export type Holder = string | typeof LITERAL_METHOD;

export interface SharedCapture {
  readonly owner: string;
  readonly irName: string;
  readonly type: ShaderType;
  readonly site: Node;
  readonly shown: Holder;
  readonly name: string;
}

const copies = new Map<string, SharedCapture>();
const indexed = new Map<string, SharedCapture>();
const captureCounts = new Map<string, number>();
const holders = new Map<Node, Holder>();

interface Wishes {
  readonly known: Set<string>;
  readonly wanted: Set<string>;
}
const wishes = fileRunTable<Wishes>();

function wishesOf(sourceFile: SourceFile): Wishes {
  let w = wishes.get(sourceFile);
  if (w === undefined) wishes.set(sourceFile, (w = { known: new Set(), wanted: new Set() }));
  return w;
}

const keyOf = (capture: SharedCapture): string => `${capture.owner}:${capture.irName}`;

export const isIndexed = (sourceFile: SourceFile, owner: string, irName: string): boolean =>
  wishesOf(sourceFile).known.has(`${owner}:${irName}`);

export function wantIndexed(sourceFile: SourceFile, capture: SharedCapture): void {
  wishesOf(sourceFile).wanted.add(keyOf(capture));
}

export function noteCopy(capture: SharedCapture): void {
  const holder = capture.shown === LITERAL_METHOD ? 'literal' : 'value';
  copies.set(`${holder}:${keyOf(capture)}`, capture);
}

export function noteIndexed(capture: SharedCapture): void {
  indexed.set(keyOf(capture), capture);
}

export const copiedCaptures = (): readonly SharedCapture[] => [...copies.values()];

export const indexedCaptures = (): readonly SharedCapture[] => [...indexed.values()];

export function noteHolder(site: Node, holder: Holder): void {
  if (typeof holders.get(site) !== 'string') holders.set(site, holder);
}

export const isHeldByLiteral = (site: Node): boolean => holders.get(site) === LITERAL_METHOD;

export function noteCaptureCount(fn: string, count: number): void {
  captureCounts.set(fn, count);
}

export const captureCountOf = (fn: string): number => captureCounts.get(fn) ?? 0;

export function settleRequests(sourceFile: SourceFile): boolean {
  const w = wishesOf(sourceFile);
  let changed = false;
  for (const key of w.wanted) {
    if (w.known.has(key)) continue;
    w.known.add(key);
    changed = true;
  }
  w.wanted.clear();
  forgetRequests();
  return changed;
}

export function forgetRequests(): void {
  copies.clear();
  indexed.clear();
  captureCounts.clear();
  holders.clear();
}
