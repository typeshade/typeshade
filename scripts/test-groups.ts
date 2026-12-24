// The groups of test files that `bun run test` runs apart, one `bun test` process each, and one
// `node --test` process for each file of `NODE` (`scripts/run-tests.ts`). The move-purity checker reads the lists below as arrays of paths
// (`scripts/move-purity/test-groups.ts`); `scripts/test-groups.test.ts` holds them to the tree.
//
// A file that calls `mock.module` (or `jest.mock`) of `bun:test` runs in a group of its own, with
// isolation (2026-10-19). A mock takes effect only for a module the process loads after it, and
// without isolation an earlier file in the same process has often loaded the mocked module already.
// `src/fuse.test.ts` mocks `core/gl-context.js` and `core/gl-compute.js`, and in a shuffled order
// (seed 11) four of its WebGL2-tier tests read the real `glContext` and failed. List such a file
// in `MOCKS`. `vi.mock` and `vi.doMock` are refused: they do not reach a transitive importer.
// A file that calls `vi.resetModules` (or `jest.resetModules`) is listed too. Without isolation it
// leaves the worker with two copies of the modules it reloads: on 2026-12-22 a later file reset the
// wasm reactor of one copy of `wasm-reactor.ts` and compiled on the other, and 8 tests failed.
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
  'src/compiler/ts/source-file-passes.test.ts',
  'src/compiler/ts/compile.backend-throw.test.ts',
  'src/compiler/ts/source-file.backend-throw.test.ts',
  'src/language-service/compiled-output-diagnostics.backend-throw.test.ts',
  'src/core/host-entry-program-install.test.ts',
  'src/core/fuse-planner-slot.test.ts',
  'src/core/ir/builder-invariants.test.ts',
  'src/core/ir/node-invariants.test.ts',
  'src/core/host-kernel-gap-gl-invariants.test.ts',
  'src/core/host-entry.test.ts',
];

// This file ran slower after other tests in the shared-worker measurements.
// Give this file a fresh worker; retain module reuse for the rest of the suite.
export const FP64 = ['src/core/fp64/df64-int-property.test.ts'];

// These files read the emitted text of a helper function: its name, its signature or its place in
// the emit. The inliner of `src/core/passes/inline-small.ts` removes such a helper, so the files run
// with it off (`src/core/testing/no-inlining.ts`). A file that tests behaviour does not belong here.
export const NO_INLINING = ['src/compiler/ts/declared-builtin-names.test.ts'];

export const NO_INLINING_MOCKS = ['src/fuse.test.ts'];

// These files run under Node, `node --test` with `scripts/node/bun-test-shim.mjs` (change 0198,
// "Bun and the transport"): their point is the native transport of `typescript/sync` or its child
// process, and that transport fails under Bun. Each test still runs once. A file that holds such
// cases among others keeps the others and moves the native ones to `<file>.native.test.ts` beside
// it. Node runs each file in a process of its own, so a file here may call `mock.module`. The
// prettier plugin parses through the native transport and declares `engines.node`, so its tests
// run here and the plugin depends on no wasm package. The server of `packages/mcp` runs under Node
// too, so that its test starts the bundle as an MCP client does.
export const NODE = [
  'packages/mcp/src/native-program.test.ts',
  'packages/mcp/src/server.test.ts',
  'packages/prettier-plugin/src/example-round-trip.test.ts',
  'packages/prettier-plugin/src/installed.test.ts',
  'packages/prettier-plugin/src/prettier-plugin.test.ts',
  'packages/prettier-plugin/src/prettier-versions.test.ts',
  'packages/prettier-plugin/src/stock-parity.test.ts',
  'src/compiler/ts/link-lifetime.native.test.ts',
  'src/compiler/ts/link-process-loss.test.ts',
  'src/compiler/ts/program/api-child-processes.test.ts',
  'src/compiler/ts/program/compile-process-loss.test.ts',
  'src/compiler/ts/program/compiler-host.native.test.ts',
  'src/compiler/ts/program/init-compiler.native.test.ts',
  'src/compiler/ts/program/open-project.native.test.ts',
  'src/compiler/ts/program/session.test.ts',
  'src/compiler/ts/program/transport-failure.test.ts',
  'src/language-service/session/request.test.ts',
];

// The setup files of the Node group: the `[test] preload` of `bunfig.toml` but the plugin that
// compiles a `*.shade.ts` for `bun test`, which none of the files of `NODE` imports.
export const NODE_PRELOAD = [
  './src/core/testing/call-layer-defaults.ts',
  './src/testing/compiler-transport-defaults.ts',
  './src/testing/reactor-stop-report.ts',
];

export type Runner = 'bun' | 'node';

export interface TestGroup {
  readonly name: string;
  readonly files: readonly string[];
  readonly isolate: boolean;
  readonly preload: readonly string[];
  readonly runner: Runner;
}

const NO_INLINING_PRELOAD = './src/core/testing/no-inlining.ts';

export function testGroups(all: readonly string[]): TestGroup[] {
  const listed = new Set([...MOCKS, ...FP64, ...NO_INLINING, ...NODE]);
  const withoutInliner = new Set(NO_INLINING_MOCKS);
  return [
    {
      name: 'shared',
      files: all.filter((f) => !listed.has(f)),
      isolate: false,
      preload: [],
      runner: 'bun',
    },
    {
      name: 'no-inlining',
      files: NO_INLINING,
      isolate: false,
      preload: [NO_INLINING_PRELOAD],
      runner: 'bun',
    },
    {
      name: 'no-inlining-mocks',
      files: NO_INLINING_MOCKS,
      isolate: true,
      preload: [NO_INLINING_PRELOAD],
      runner: 'bun',
    },
    {
      name: 'mocks',
      files: MOCKS.filter((f) => !withoutInliner.has(f)),
      isolate: true,
      preload: [],
      runner: 'bun',
    },
    { name: 'fp64', files: FP64, isolate: true, preload: [], runner: 'bun' },
    { name: 'node', files: NODE, isolate: true, preload: NODE_PRELOAD, runner: 'node' },
  ];
}
