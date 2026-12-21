// ═══ The submission of recorded calls, and the error of a failed one (change 0138, R2) ═══
//
// A call of a kernel function or a `@compute` entry whose arguments include a resource (a
// `Buffer`, a `Uniform`) does not block (change 0138, R2): it is recorded, and the runtime submits
// what was recorded when the current microtask checkpoint ends, or sooner when a `read()`, a call
// with plain data only, or any other use of the order of calls needs it (Amendment A5, Q4 and
// defaults 2, 4 and 9). The order itself is `kernelQueue` (below), which keeps the
// recorded calls apart until it submits them.
//
// A recorded call that fails has nobody waiting on it. Its error, with the line of the call
// recorded when the call was made, is thrown at the next `read()` or call (A5, default 7). A
// `Buffer` the call wrote keeps it until `set(data)` or `resize()` (the owner's decision of
// 2026-11-11).
//
// The end of a checkpoint cannot be seen from JavaScript: the submission comes in the next task,
// so calls that tasks before it record join it. The order of calls is kept (deviation D-f).
//
// Like the rest of `typeshade/runtime` it imports no compiler.

import { fuseSlot } from './fuse-scope.js';
import { hostGlobal, type HostSetTimeout } from './host-globals.js';
import type { WebGL2RenderingContext } from './gl-types.js';

const timer = (): HostSetTimeout => hostGlobal('setTimeout');

/** Run `f` after the current microtask checkpoint ends: in the next task. A promise's reaction
 *  runs before it, so calls made on either side of an `await` of a settled promise stay in one
 *  submission (A5, default 4). */
export const afterCheckpoint: (f: () => void) => void = (() => {
  const g = globalThis as {
    setImmediate?: (f: () => void) => unknown;
    MessageChannel?: new () => {
      port1: { onmessage: (() => void) | null; unref?: () => void };
      port2: { postMessage(v: unknown): void };
    };
  };
  if (typeof g.setImmediate === 'function') {
    const set = g.setImmediate;
    return (f) => void set(f);
  }
  if (typeof g.MessageChannel === 'function') {
    // A page has no setImmediate; a message is a task with no clamp, which a timer has.
    const channel = new g.MessageChannel();
    const waiting: (() => void)[] = [];
    channel.port1.onmessage = () => waiting.shift()?.();
    channel.port1.unref?.();
    return (f) => {
      waiting.push(f);
      channel.port2.postMessage(0);
    };
  }
  return (f) => void timer()(f, 0);
})();

/** The error of a recorded call that failed, not yet thrown at a `read()` or a call. */
let failed: unknown;

/**
 * The line of the host's call, read off the stack: the first frame below the generated
 * module's function that called `entry`, past `between` more frames of the runtime. Undefined
 * where the runtime gives no stack.
 */
export function callSite(entry: (...args: never) => unknown, between = 0): string | undefined {
  const holder: { stack?: string | undefined } = {};
  const capture = (
    Error as { captureStackTrace?: (o: object, f: (...args: never) => unknown) => void }
  ).captureStackTrace;
  if (capture !== undefined) capture(holder, entry);
  else holder.stack = new Error().stack;
  const frames = (holder.stack ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('at ') || /@/.test(l));
  // With captureStackTrace the first frame is the generated function of the module, and the host's
  // line is the one below it. Without it, the frames of the runtime come first.
  const host =
    capture !== undefined
      ? frames[1 + between]
      : frames.find((l) => !/[\\/](core|runtime)[\\/]|\.shade\./.test(l));
  return host?.replace(/^at /, '');
}

export function siteOf(
  at: Error | undefined,
  entry: (...args: never) => unknown,
  between = 0,
): string | undefined {
  const frames = (at?.stack ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('at ') || /@/.test(l));
  return frames[1]?.replace(/^at /, '') ?? callSite(entry, between);
}

/**
 * The line of the host's call, read off the stack where no single function of the runtime is the
 * one the host called (the program runtime's dispatch and draw on each tier): the first frame
 * outside the runtime's own `core` and `runtime` modules and a generated module, a test file
 * counting as the host's. Undefined where the runtime gives no stack. Not API.
 */
export function hostSite(): string | undefined {
  // The runtime's own frames can outnumber the default limit of ten.
  const limit = (Error as { stackTraceLimit?: number | undefined }).stackTraceLimit;
  (Error as { stackTraceLimit?: number | undefined }).stackTraceLimit = 64;
  const stack = new Error().stack;
  (Error as { stackTraceLimit?: number | undefined }).stackTraceLimit = limit;
  const frames = (stack ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('at ') || /@/.test(l));
  const host = frames.find(
    (l) => /\.test\.[cm]?[jt]s\b/.test(l) || !/[\\/](core|runtime|rhi)[\\/]|\.shade\./.test(l),
  );
  return host?.replace(/^at /, '');
}

/** The error a recorded call `call` (`"step()"`) failed with, made again with the line it was
 *  called at, of the same kind (`TypeError`, `RangeError`, `Error`), and the original as its
 *  cause. */
export function failedAt(err: unknown, call: string, site: string | undefined): unknown {
  // The error of an earlier failed call, which a later call that took its `Buffer` threw again,
  // stays as it is: it names the line of the call that failed.
  if (!(err instanceof Error) || made.has(err)) return err;
  const Kind = (
    err instanceof TypeError ? TypeError : err instanceof RangeError ? RangeError : Error
  ) as ErrorConstructor;
  const where = site === undefined ? '' : ` at ${site}`;
  const error = new Kind(
    `${err.message}\n(${call} was called${where} and recorded; it failed when it was submitted, and this is the next read() or call: change 0138, R2.)`,
    { cause: err },
  );
  made.add(error);
  return error;
}

/** The errors {@link failedAt} made. */
const made = new WeakSet<object>();

/** Keep the error of a recorded call for the next `read()` or call. The first one waits; a later
 *  one is the cause of no thrown error, since the calls after a failed one ran apart from it. */
export function noteFailure(err: unknown): void {
  if (failed === undefined) failed = err;
}

/** Throw the error of a recorded call that failed at the next `read()` or call, wherever it is.
 *  This pending copy is thrown once; a `Buffer` the call wrote keeps the error too, and throws it
 *  at each later call that takes it and at its `read()` until `set(data)` or `resize()` (the
 *  owner's decision of 2026-11-11). */
export function throwFailure(): void {
  if (failed === undefined) return;
  const err = failed;
  failed = undefined;
  throw err;
}

/** Whether a recorded call failed and its error waits for the next `read()` or call. Not API: a
 *  test reads it. */
export function failurePending(): boolean {
  return failed !== undefined;
}

/** The WebGL2 contexts the calls of the running submission used, which its end flushes. */
const touched = new Set<WebGL2RenderingContext>();

/** A call of the running submission ran on `gl` (change 0138, Amendment A5, default 6). */
export function usedGl(gl: WebGL2RenderingContext): void {
  touched.add(gl);
}

/** End a submission: flush each WebGL2 context its calls used, so the GPU starts on them while
 *  the host goes on (Amendment A5, default 6). A `read()` of what they wrote waits on a fence. */
export function flushSubmission(): void {
  for (const gl of touched) gl.flush();
  touched.clear();
}

export const kernelQueue = {
  last: Promise.resolve() as Promise<unknown>,
  pending: 0,
  held: [] as (() => void)[],
  scheduled: false,
  run<T>(f: () => Promise<T>): Promise<T> {
    fuseSlot.active?.refuse('the kernel queue', 'a call that joins it');
    this.submit();
    return this.enqueue(f);
  },
  enqueue<T>(f: () => Promise<T>): Promise<T> {
    this.pending++;
    const p = this.last.then(f);
    this.last = p
      .catch(() => undefined)
      .finally(() => {
        this.pending--;
      });
    return p;
  },
  record<T>(f: () => Promise<T>): Promise<T> {
    fuseSlot.active?.refuse('the kernel queue', 'a call that joins it');
    return new Promise<T>((resolve, reject) => {
      this.held.push(() => {
        this.enqueue(f).then(resolve, reject);
      });
      if (!this.scheduled) {
        this.scheduled = true;
        afterCheckpoint(() => {
          this.scheduled = false;
          this.submit();
        });
      }
    });
  },
  busy(): boolean {
    return this.pending > 0 || this.held.length > 0;
  },
  submit(): void {
    if (this.held.length === 0) return;
    for (const join of this.held.splice(0)) join();
    void this.enqueue(async () => flushSubmission());
  },
  whenIdle(f: () => void): void {
    fuseSlot.active?.refuse('the kernel queue', 'a call that waits on it');
    this.submit();
    if (this.pending === 0) f();
    else void this.enqueue(async () => f());
  },
  idle(): Promise<unknown> {
    fuseSlot.active?.refuse('the kernel queue', 'a call that waits on it');
    this.submit();
    return this.last;
  },
};
