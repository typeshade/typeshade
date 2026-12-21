import { TS_CODES } from '../codes.js';

export type CompilerStop = 'not-initialized' | 'stopped';

const SENTENCES: Readonly<Record<CompilerStop, string>> = {
  'not-initialized':
    "The compiler is not initialized in this host. Call 'await initCompiler()' from 'typeshade/wasm' once before compile().",
  stopped:
    "The compiler stopped after an internal failure. Call 'await initCompiler()' from 'typeshade/wasm' again before compile().",
};

export class CompilerNotInitialized extends Error {
  override readonly name = 'CompilerNotInitialized';
  readonly code = TS_CODES.COMPILER_NOT_INITIALIZED;

  constructor(
    readonly stop: CompilerStop,
    cause?: unknown,
  ) {
    super(SENTENCES[stop], cause === undefined ? undefined : { cause });
  }
}

export function unlessNotInitialized<T>(
  use: () => T,
  refused: (error: CompilerNotInitialized) => T,
): T {
  try {
    return use();
  } catch (error) {
    if (error instanceof CompilerNotInitialized) return refused(error);
    throw error;
  }
}
