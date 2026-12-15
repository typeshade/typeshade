import type { PackBinding, PackEntry } from '../manifest-types.js';

export interface PackAtomicFallbackEntry {
  readonly resolve: PackEntry;
  readonly perInvocation: number;
}

export interface PackAtomicFallbackLog {
  readonly group: number;
  readonly binding: number;
  readonly entries: Readonly<Record<string, PackAtomicFallbackEntry>>;
}

export type PackAtomicFallback =
  | {
      readonly wgsl: string;
      readonly bindings: readonly PackBinding[];
      readonly entries: readonly PackEntry[];
      readonly log: PackAtomicFallbackLog;
    }
  | { readonly none: string };
