import type { MutationKind } from './source-mutation.js';

export interface KnownDivergence {
  readonly source: string;
  readonly seed: number;
  readonly kind: MutationKind;
  readonly compiler: string;
  readonly editor: string;
}

export const KNOWN_DIVERGENCES: readonly KnownDivergence[] = [
  {
    source: 'gallery/workgroup-override/workgroup-override.shade.ts',
    seed: 16,
    kind: 'literal-boundary',
    compiler:
      'error TS8015: Backend emit failed: "override<u32> = 1e40" is a u32 literal no target can spell',
    editor: 'no error; only the TS8026 workgroup-limit warning',
  },
];

export const BACKEND_WARNING_CODE = 'TS8015';

export const UNMUTATED_BACKEND_WARNINGS: readonly string[] = [
  'gallery/clip-planes/clip-planes.shade.ts',
  'gallery/cube-array-gather/cube-array-gather.shade.ts',
  'gallery/msaa-resolve/msaa-resolve.shade.ts',
  'gallery/packed-bytes/packed-bytes.shade.ts',
];
