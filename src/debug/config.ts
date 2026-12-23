import { hostRun } from '../core/host-externs.js';
import type { HostImplementations } from '../core/host-externs.js';
import type { ConsoleSink } from '../core/console.js';
import type { ModuleDecl } from '../core/ir/nodes.js';
import type { DebugSession } from './session.js';
import { startDebugSession } from './session.js';
import type { DebugLaunchConfig } from './config/types.js';
import { resolveInvocation } from './config/invocation.js';
import { resolveBindings } from './config/bindings.js';

/** Everything wrong with a configuration, as sentences, before anything runs.
 *
 *  Exported from `typeshade/debug`.
 */
export class DebugConfigError extends Error {
  /** One sentence per problem, in the order they were found. */
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`typeshade/debug: ${problems.join('; ')}`);
    this.name = 'DebugConfigError';
    this.problems = problems;
  }
}

const CONFIG_KEYS: ReadonlySet<string> = new Set([
  'type',
  'request',
  'name',
  'program',
  'entry',
  'stopOnEntry',
  'maxSteps',
  'precision',
  'derivatives',
  'invocation',
  'bindings',
  'breakpoints',
]);

/** Start a stepped run from a launch configuration.
 *
 *  This is the one call an adapter makes. It resolves the invocation into the entry's
 *  positional arguments, checks every binding against its declared type, applies the
 *  configuration's precision and derivative policy, and hands back a session already stopped
 *  on the entry's first statement (or on the first breakpoint, with `stopOnEntry: false`).
 *
 *  One case comes back already FINISHED rather than stopped: a module with no source spans,
 *  which is every module authored through the `fn()` EDSL. A run stops only where there is a
 *  line to show, so there is nothing to stop at. The configuration is still resolved and its
 *  problems still reported; what a caller does not get is a pause.
 *
 *  Every problem it can see is reported together, before the shader runs a single statement,
 *  as a {@link DebugConfigError} listing them: a misspelled builtin alongside a uniform of the
 *  wrong shape, rather than one error per attempt.
 *
 *  Exported from `typeshade/debug`.
 *
 *  @param m - the module to run, as `compile()` produced it.
 *  @param config - the run to start.
 *  @param hooks - what cannot ride in a JSON configuration: `consoleSink`, where the
 *    `console.*` calls the run steps over go ({@link DebugSessionOptions.consoleSink}), and
 *    `externs`, the implementation of each host symbol ({@link DebugSessionOptions.externs}).
 *  @returns the session, already stopped on its first statement, or already finished when the
 *    module carries no spans.
 *  @throws {@link DebugConfigError} when the configuration does not fit the module.
 *
 *  @example
 *  ```ts
 *  import { compile } from 'typeshade'
 *  import { startDebugSessionFromConfig } from 'typeshade/debug'
 *
 *  const { module } = compile(src)
 *  const s = startDebugSessionFromConfig(module, {
 *    entry: 'fs',
 *    invocation: { position: [100.5, 50.5, 0, 1], inputs: { uv: [0.5, 0.25] } },
 *    bindings: { camera: { pos: [0, 0, 5] } },
 *  })
 *  ```
 *
 *  @see {@link startDebugSession} for the lower-level call this wraps.
 *  @see {@link DEBUG_LAUNCH_SCHEMA} for the same shape as JSON Schema.
 */
export function startDebugSessionFromConfig(
  m: ModuleDecl,
  config: DebugLaunchConfig,
  hooks?: {
    readonly consoleSink?: ConsoleSink;
    readonly externs?: HostImplementations | undefined;
  },
): DebugSession {
  const problems: string[] = [];
  for (const key of Object.keys(config)) {
    if (!CONFIG_KEYS.has(key)) {
      problems.push(
        `"${key}" is not a launch configuration key; it takes ` +
          `${[...CONFIG_KEYS].sort().join(', ')}`,
      );
    }
  }
  const structs = new Map(m.structs.map((s) => [s.name, s]));
  const decl = m.funcs.find((f) => f.name === config.entry);
  if (!decl) {
    const names = m.funcs.map((f) => f.name).join(', ');
    throw new DebugConfigError([
      `no function "${config.entry}" in module; it declares ${names || 'none'}`,
    ]);
  }
  if (config.derivatives === 'quad') {
    problems.push(
      "derivatives: 'quad' is not implemented; docs/debugging.md decision 4 defers the 2x2 " +
        "quad evaluation, so 'zero' is the only mode that exists today",
    );
  }
  if (
    config.maxSteps !== undefined &&
    (!Number.isInteger(config.maxSteps) || config.maxSteps <= 0)
  ) {
    problems.push('maxSteps must be a positive integer');
  }

  const args = resolveInvocation(decl, config.invocation ?? {}, structs, problems);
  const bindings = resolveBindings(m, config.bindings ?? {}, structs, problems, decl);
  if (problems.length > 0) throw new DebugConfigError(problems);

  const call = 'startDebugSessionFromConfig(module, config';
  hostRun(m, hooks?.externs, call)?.check(config.entry);

  return startDebugSession(m, config.entry, args, {
    precision: config.precision,
    gpuStubs: config.derivatives === 'zero',
    bindings,
    breakpoints: config.breakpoints,
    stopOnEntry: config.stopOnEntry,
    maxSteps: config.maxSteps,
    consoleSink: hooks?.consoleSink,
    externs: hooks?.externs,
  });
}
