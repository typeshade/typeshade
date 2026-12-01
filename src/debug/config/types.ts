import type { CpuValue } from '../../core/cpu-runtime.js';
import type { CpuPrecision } from '../../core/oracle.js';
import type { DebugBreakpoint } from '../session.js';

/** One invocation's inputs, keyed the way the shader declares them.
 *
 *  Builtin inputs are named by their WGSL id (`vertex_index`, `position`,
 *  `global_invocation_id`) at the top level. Everything else, a `@location(n)` vertex
 *  attribute or an interpolated varying, goes in `inputs` under the parameter's or the struct
 *  field's own name.
 *
 *  Anything omitted reads as the zero of its type, which is what the Playground's "Run on the
 *  CPU" does today, so an invocation names only the inputs it cares about.
 *
 *  For a `@compute` entry, supplying `global_invocation_id` alone is the common case, so
 *  `workgroup_id`, `local_invocation_id` and `local_invocation_index` are **derived** from it
 *  and the entry's declared workgroup size rather than left at zero. Supplying one of them
 *  explicitly overrides the derivation; supplying one that contradicts it is an error rather
 *  than a silent pick, because a wrong invocation id makes a whole debugging session lie.
 *
 *  `num_workgroups` is the exception: it is a property of the DISPATCH, not of any one
 *  invocation, so nothing here can derive it. {@link dispatch} supplies it.
 *
 *  Exported from `typeshade/debug`.
 */
export interface DebugInvocation {
  /** Builtin inputs by WGSL id. A `vecN` builtin is a flat array, a scalar one a number. */
  readonly [builtin: string]: CpuValue | DebugInputs | readonly number[] | undefined;
  /** Non-builtin stage inputs, by parameter name or entry-IO struct field name. */
  readonly inputs?: DebugInputs;
  /** How many workgroups the dispatch has, as `[x, y, z]`. Default `[1, 1, 1]`.
   *
   *  This is what `num_workgroups` reads, and it is a separate field rather than a builtin id
   *  because it is not a property of the invocation being debugged: `global_invocation_id`
   *  says which invocation, and no amount of arithmetic on it says how many there are.
   *
   *  `[1, 1, 1]` and not zeros, which is the default every other omitted input gets: a
   *  dispatch of zero workgroups runs nothing, so zero is never the answer a session wants,
   *  and a kernel guarded by `gid.x < num_workgroups.x * 8u` would take the empty branch on
   *  every invocation and look like a shader that does nothing. Supplying `num_workgroups`
   *  directly overrides this; supplying one that contradicts it is an error, the same rule the
   *  derived ids follow. */
  readonly dispatch?: readonly [number, number, number];
}

/** `@location(n)` stage inputs by name: a vertex attribute, an interpolated varying.
 *
 *  Exported from `typeshade/debug`.
 */
export interface DebugInputs {
  readonly [name: string]: CpuValue;
}

/** A debug run, as an IDE's `launch.json` entry, a Playground form, or a test's argument.
 *
 *  `entry` is the only required field. Omitted invocation and binding values use their type's
 *  zero where one exists, with the builtin exceptions {@link DebugInvocation} names. Launch
 *  options have their own defaults; an omitted `maxSteps` leaves the run unbounded.
 *
 *  The first four fields are the launch envelope an IDE fills in and the engine ignores; they
 *  are declared so that one schema describes the whole file a user edits, rather than the
 *  engine's half of it. {@link DEBUG_LAUNCH_SCHEMA} is the same shape as JSON Schema, for an
 *  extension to contribute verbatim.
 *
 *  Exported from `typeshade/debug`.
 */
export interface DebugLaunchConfig {
  /** The debug type an IDE dispatches on. Always `'typeshade'`; ignored by the engine. */
  readonly type?: 'typeshade';
  /** `'launch'`, since attaching to a running shader is not a thing that exists. Ignored. */
  readonly request?: 'launch';
  /** The configuration's display name in the IDE. Ignored here. */
  readonly name?: string;
  /** The `.shade.ts` file. Optional: the engine is handed a compiled module, so it ignores
   *  this, and `entry` is the only key it requires. An adapter reads it to know what to
   *  compile.
   *
   *  An adapter should also hand it back to the compiler as `CompileOptions.fileName`. That is
   *  what makes the module's spans name this file, and a {@link DebugBreakpoint} carrying a
   *  path is matched against those spans: compiled without it, every span says
   *  `typeshade-input.ts` and a file-qualified breakpoint arms nothing. */
  readonly program?: string;
  /** The entry point to invoke, by name. Required. */
  readonly entry: string;
  /** Stop before the entry's first statement. Default `true`; `false` runs to the first
   *  breakpoint instead. */
  readonly stopOnEntry?: boolean;
  /** A positive integer budget of statement events for the whole session. Omitted or
   *  `undefined`, the run is unbounded. The count is cumulative across pauses and stepping;
   *  exhaustion throws the existing {@link DebugSessionOptions.maxSteps} error. */
  readonly maxSteps?: number;
  /** What the arithmetic means. Default `'f32'`; see {@link DebugSessionOptions.precision}. */
  readonly precision?: CpuPrecision;
  /** What a screen-space derivative reads as. `'zero'` accepts the stub value and marks it
   *  as a stand-in ({@link DebugSession.stubbedIntrinsics}); `'quad'` is the 2×2 evaluation
   *  `docs/debugging.md` decision 4 defers, and asking for it is an error naming that
   *  decision rather than a silent fallback to zero. Omitted, a derivative throws. */
  readonly derivatives?: 'zero' | 'quad';
  /** This invocation's inputs. */
  readonly invocation?: DebugInvocation;
  /** Uniform and storage values by declared name, in the CPU value model: a number for a
   *  scalar, a flat array for a vector or matrix (column-major), an object keyed by field
   *  name for a struct, an array for an array. An omitted binding reads as its zero, except a
   *  runtime-sized array, which has none. */
  readonly bindings?: Readonly<Record<string, CpuValue>>;
  /** Breakpoints to arm before the run starts. */
  readonly breakpoints?: readonly DebugBreakpoint[];
}
