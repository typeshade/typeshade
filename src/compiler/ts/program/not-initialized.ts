import { TS_CODES } from '../codes.js';

export type CompilerStop =
  'not-initialized' | 'no-build' | 'too-deep' | 'failed-once' | 'restarting' | 'stopped';

const SENTENCES: Readonly<Record<CompilerStop, string>> = {
  'not-initialized':
    "The compiler is not initialized in this host. Compile at build time with 'typeshade/vite'. A page that compiles at run time, such as a playground, calls 'await initCompiler()' from 'typeshade/wasm' once before compile().",
  'no-build':
    'This host has no native TypeScript binary, and the TypeScript wasm build could not start.',
  'too-deep':
    'The source nests too deeply for the wasm build of the compiler. Shorten the nesting.',
  'failed-once':
    'The compiler stopped on this source after an internal failure, and it started again.',
  restarting:
    "The compiler stopped after an internal failure, and it starts again. Compile again after 'await initCompiler()' from 'typeshade/wasm' resolves.",
  stopped:
    "The compiler stopped after an internal failure. Call 'await initCompiler()' from 'typeshade/wasm' again before compile().",
};

const STACK_OVERFLOW = /maximum call stack/i;

export function stackOverflowIn(error: unknown): boolean {
  for (let at = error; at instanceof Error; at = at.cause) {
    if (at instanceof RangeError && STACK_OVERFLOW.test(at.message)) return true;
  }
  return false;
}

const detailOf = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

export class CompilerNotInitialized extends Error {
  override readonly name = 'CompilerNotInitialized';
  readonly code = TS_CODES.COMPILER_NOT_INITIALIZED;

  constructor(
    readonly stop: CompilerStop,
    cause?: unknown,
  ) {
    super(
      stop === 'no-build' ? `${SENTENCES[stop]} ${detailOf(cause)}` : SENTENCES[stop],
      cause === undefined ? undefined : { cause },
    );
  }
}

export function againAfterRestart<T>(use: () => T): T {
  try {
    return use();
  } catch (error) {
    if (!(error instanceof CompilerNotInitialized) || error.stop !== 'failed-once') throw error;
    return use();
  }
}

export function unlessNotInitialized<T>(
  use: () => T,
  refused: (error: CompilerNotInitialized) => T,
): T {
  try {
    return againAfterRestart(use);
  } catch (error) {
    if (error instanceof CompilerNotInitialized) return refused(error);
    throw error;
  }
}
