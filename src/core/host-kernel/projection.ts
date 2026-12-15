import type { EntryBinding } from '../host-entry.js';

export interface KernelProjection {
  readonly wgsl: string;
  readonly wgslInteger?: string;
  readonly wgslSubgroup?: string;
  readonly wgslSubgroupInteger?: string;
  readonly arrays: readonly EntryBinding[];
}
