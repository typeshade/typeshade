import type { HostExport } from '../host-face-contracts.js';
import type { TsCompilerDiagnostic } from '../diagnostic.js';
import type { TypeshadeTiers } from './tiers.js';

/** How {@link hostFace} is called. */
export interface HostFaceOptions {
  /** The shader module's path, carried into the diagnostics and named in the generated files. */
  readonly fileName: string;
  /** The exact identity of this module's fusion records (change 0122). Defaults to `fileName`;
   *  an empty string is an explicit identity. Distinct modules that can share a fusion scope
   *  need distinct identities. This does not change source paths, imports, diagnostics or
   *  views, and has no effect with `fuse: false`. */
  readonly origin?: string | undefined;
  /** The specifier the generated module imports its runtime from. Defaults to
   *  `typeshade/runtime/internal`; a test points it at the source file. A tool that runs the
   *  generated module without a bundler (change 0062) maps `typeshade/runtime/internal` to the
   *  package's own copy, as a bundler does: it is what a generated module imports, not API for
   *  a host to import. */
  readonly runtime?: string | undefined;
  /** `'gpu'` records each `console.*` call a GPU entry reaches into the `_console` buffer
   *  (change 0014). The Vite plugin sets it in `vite dev`. Production retains an optional
   *  manifest variant without recording; `'never'` omits that variant too. */
  readonly console?: 'gpu' | 'never' | undefined;
  /** Put the program's portable IR in the manifest, the default export, so the load-time
   *  emitter (`typeshade/emit`) can emit it again (change 0025). */
  readonly ir?: boolean | undefined;
  /** Write into the face of each kernel function that lowers the facts of its loops and the
   *  lowered module they name as portable IR, which the planner of `typeshade/fuse` fuses a
   *  chain of its calls from (change 0058). Enabled by default (change 0085); `false` omits
   *  these facts to reduce generated size. Ordinary input projection remains independent. */
  readonly fuse?: boolean | undefined;
  /** Reads a shader file the module imports (Rule 3.9), and a package's `package.json`: the
   *  module and what it imports are one program, and its face is the module's own exports and
   *  re-exports. The Vite plugin reads from disk. */
  readonly readDocument?: ((fileName: string) => string | undefined) | undefined;
  /** The specifier the generated module imports its GLSL from, when it has GLSL: the WebGL2
   *  tier awaits that module before its first program of the module, so a page on WebGPU never
   *  loads it (change 0183). Absent, the GLSL stays in the generated module. */
  readonly glModule?: string | undefined;
  /** The specifier the generated module imports its CPU-tier form from: the body of each entry
   *  and each loop, which only a CPU call runs. The CPU tier awaits that module before its first
   *  call of the module, so a page on a GPU tier never loads it, and a bundler that splits keeps
   *  the CPU runtime out of the first load (change 0195). The host form, which every tier needs,
   *  stays in the generated module. Absent, or with a list of `tiers` that leaves out the CPU
   *  tier, the form stays in the generated module or is left out. */
  readonly cpuModule?: string | undefined;
  /** The specifier of the module that holds the load form of the manifest: the default export
   *  without the GLSL fields `gl` and `glsl`, whose read throws (Rule 11.10, change 0223). The
   *  generated module then imports it and fills the two fields into the same object. It needs
   *  `loadGlModule` too. Absent, or for a manifest with no GLSL, the generated module holds the
   *  whole manifest. */
  readonly loadModule?: string | undefined;
  /** The specifier that the load form imports the `gl` of the manifest from. The WebGL2 tier
   *  loads that module when it loads the program, and no other tier does. */
  readonly loadGlModule?: string | undefined;
  /** Write every shader text of the face and of its manifest through `minifyShaderText`: no
   *  comment, and a space only where two tokens would merge (change 0187). The Vite plugin sets
   *  it in a build and the bake of the prebuilt faces sets it; `vite dev` and the `typeshade` command leave it
   *  off. It has no effect with `ir: true`, whose manifest must emit again byte for byte
   *  (Rule 11.10). */
  readonly compact?: boolean | undefined;
  /** The tiers the build keeps (change 0195). Absent means every tier. A list without `'cpu'`
   *  writes no CPU-tier form: the module holds the host form of each function, which every tier
   *  needs, and the body of each entry and kernel is left out. A kernel that only the CPU tier
   *  can run is written as an export that refuses its call. */
  readonly tiers?: TypeshadeTiers | undefined;
  /** The file a specifier written in `fromFile` names; defaults to the rule `compile()` uses. */
  readonly resolveImport?:
    ((fromFile: string, specifier: string) => string | undefined) | undefined;
}

/** The host face of one shader module. */
export interface HostFace {
  /** The module's own diagnostics. When one is an error, `code` is absent and a build fails
   *  with these, and `exports` and `view` are absent too. A `message` diagnostic names a symbol
   *  that the host's shader text supplies, which `typeshade/runtime` does not load. */
  readonly diagnostics: readonly TsCompilerDiagnostic[];
  readonly exports?: readonly HostExport[];
  /** The host view's text (`name.shade.typeshade.ts`). */
  readonly view?: string;
  /** The generated module's JavaScript. */
  readonly code?: string;
  /** The JavaScript of the module `glModule` names, present when `code` imports it. */
  readonly gl?: string;
  /** The JavaScript of the module `cpuModule` names, present when `code` imports it. */
  readonly cpu?: string;
  /** The JavaScript of the module `loadModule` names, present when `code` imports it. */
  readonly load?: string;
  /** The JavaScript of the module `loadGlModule` names, present when `load` imports it. */
  readonly loadGl?: string;
  /** Every file the compile read, the module first: what a bundler watches, so an edit to a
   *  file the module imports rebuilds it. */
  readonly files: readonly string[];
}
