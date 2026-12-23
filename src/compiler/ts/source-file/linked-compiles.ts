import type { CompileTsSourceResult } from '../source-file.js';
import type { LinkedCompile } from './program-types.js';

const linkedCompiles = new WeakMap<CompileTsSourceResult, LinkedCompile>();

export function noteLinkedCompile(result: CompileTsSourceResult, linked: LinkedCompile): void {
  linkedCompiles.set(result, linked);
}

export function linkedCompileOf(result: CompileTsSourceResult): LinkedCompile | undefined {
  return linkedCompiles.get(result);
}
