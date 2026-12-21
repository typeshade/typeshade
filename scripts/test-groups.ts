// The groups of test files that `bun run test` runs apart, one `bun test` process each
// (`scripts/run-tests.ts`). The move-purity checker reads the lists below as arrays of paths
// (`scripts/move-purity/test-groups.ts`); `scripts/test-groups.test.ts` holds them to the tree.
//
// A file that calls `mock.module` (or `jest.mock`) of `bun:test` runs in a group of its own, with
// isolation (2026-10-19). A mock takes effect only for a module the process loads after it, and
// without isolation an earlier file in the same process has often loaded the mocked module already.
// `src/fuse.test.ts` mocks `core/gl-context.js` and `core/gl-compute.js`, and in a shuffled order
// (seed 11) four of its WebGL2-tier tests read the real `glContext` and failed. List such a file
// in `MOCKS`. `vi.mock` and `vi.doMock` are refused: they do not reach a transitive importer.
export const MOCKS = [
  'src/fuse.test.ts',
  'src/core/host-entry-program-tiers.test.ts',
  'src/compiler/ts/host-entry-tiers.test.ts',
  'src/compiler/ts/host-kernel-made-gl.test.ts',
  'src/compiler/ts/host-kernel-lazy-gl.test.ts',
  'src/compiler/ts/host-kernel-lazy-cpu.test.ts',
  'src/compiler/ts/host-kernel-gpu-only.test.ts',
  'src/runtime/device-gpu-only.test.ts',
  'src/core/host-kernel-counted.test.ts',
  'src/core/host-kernel-growing.test.ts',
  'src/compiler/ts/host-face-fallback.test.ts',
  'src/compiler/ts/host-face-subgroup.test.ts',
  'src/runtime/device-frames-gl.test.ts',
  'src/runtime/device-host-gl.test.ts',
  'src/runtime/gl-compute-host.test.ts',
  'src/runtime/gl-compute-textures.test.ts',
  'src/move-declarations-placement.test.ts',
  'src/language-service/hover-definition-queries.test.ts',
  'src/compiler/ts/source-file-passes.test.ts',
  'src/compiler/ts/compile.backend-throw.test.ts',
  'src/compiler/ts/source-file.backend-throw.test.ts',
  'src/language-service/compiled-output-diagnostics.backend-throw.test.ts',
];

// This file ran slower after other tests in the shared-worker measurements.
// Give this file a fresh worker; retain module reuse for the rest of the suite.
export const FP64 = ['src/core/fp64/df64-int-property.test.ts'];

// These files read the emitted text of a helper function: its name, its signature or its place in
// the emit. The inliner of `src/core/passes/inline-small.ts` removes such a helper, so the files run
// with it off (`src/core/testing/no-inlining.ts`). A file that tests behaviour does not belong here.
export const NO_INLINING = ['src/compiler/ts/declared-builtin-names.test.ts'];

export const NO_INLINING_MOCKS = ['src/fuse.test.ts'];

export interface TestGroup {
  readonly name: string;
  readonly files: readonly string[];
  readonly isolate: boolean;
  readonly preload: readonly string[];
}

const NO_INLINING_PRELOAD = './src/core/testing/no-inlining.ts';

export function testGroups(all: readonly string[]): TestGroup[] {
  const listed = new Set([...MOCKS, ...FP64, ...NO_INLINING]);
  const withoutInliner = new Set(NO_INLINING_MOCKS);
  return [
    { name: 'shared', files: all.filter((f) => !listed.has(f)), isolate: false, preload: [] },
    { name: 'no-inlining', files: NO_INLINING, isolate: false, preload: [NO_INLINING_PRELOAD] },
    {
      name: 'no-inlining-mocks',
      files: NO_INLINING_MOCKS,
      isolate: true,
      preload: [NO_INLINING_PRELOAD],
    },
    {
      name: 'mocks',
      files: MOCKS.filter((f) => !withoutInliner.has(f)),
      isolate: true,
      preload: [],
    },
    { name: 'fp64', files: FP64, isolate: true, preload: [] },
  ];
}
