// ═══ typeshade/debug: stepping one shader invocation on the CPU ═══
//
// The engine behind `docs/debugging.md`: the CPU oracle's own walk, re-spelled as a generator
// that stops at statement boundaries, so an author can step through the `"use typeshade"`
// source they wrote and inspect what each statement computed.
//
// Its own subpath rather than a corner of `./dev`, because the two have different consumers.
// `./dev` is lint, diagnostics and optimizer measurement, imported by tests; this is imported
// by an IDE's debug adapter and by the Playground, and a subpath is the cheapest way to keep
// the two dependency graphs apart.
//
// Import as `typeshade/debug`.

export {
  startDebugSession,
  type DebugBreakpoint,
  type DebugPause,
  type DebugSession,
  type DebugSessionOptions,
  type DebugStackFrame,
} from './debug/session.js';

// The launch configuration: one shape for an IDE's launch.json, the Playground's form and a
// headless test, with the resolver that turns it into a started session.
export { startDebugSessionFromConfig, DebugConfigError } from './debug/config.js';
export { resolveInvocation } from './debug/config/invocation.js';
export { resolveBindings } from './debug/config/bindings.js';
export { DEBUG_LAUNCH_SCHEMA } from './debug/config/schema.js';
export type { DebugLaunchConfig, DebugInvocation, DebugInputs } from './debug/config/types.js';

// Watch expressions: what is this expression, here, now. The engine half of a DAP `evaluate`
// and of a Playground watch box, compiled by the real front end against the paused frame.
export {
  compileWatch,
  DebugWatchError,
  type CompiledWatch,
  type DebugWatchValue,
} from './debug/watch.js';

// Reading a shader value back out in the types the author wrote.
export { formatCpuValue, createValueFormatter } from './core/debug/value.js';

// The span an author's breakpoint resolves against, and the reader for it, re-exported here
// so a debug adapter needs one import, not two.
export { sourceSpanOf, type SourceSpan } from './core/ir/span.js';
// The value model every local, parameter and binding is spelled in.
export type { CpuValue, CpuStruct } from './core/cpu-runtime.js';
export type { CpuPrecision } from './core/oracle.js';
