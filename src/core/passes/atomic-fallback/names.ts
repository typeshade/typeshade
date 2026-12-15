export const FALLBACK_NAMES = {
  binding: '_atomicLog',
  struct: '_AtomicLog',
  push: '_atomic_push',
  resolveSuffix: '__resolve',
} as const;

export const REQUEST_WORDS = 4;
export const LOG_HEADER_BYTES = 16;
export const RESOLVE_WORKGROUP = 64;
export const RESOLVE_GROUPS = 256;
export const INDIRECT_ISSUE = 2345;
export const FRAGMENT_ISSUE = 2338;
export const UNBOUNDED_LOOP_ISSUE = 2339;

export const MAX_KIND = 0;
export const MIN_KIND = 1;

export const siteId = (cls: number, kind: number): number => cls * 2 + kind;
