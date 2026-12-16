import {
  createRuntimeOver,
  type CodegenRuntime,
  type CodegenRuntimeOptions,
} from './cpu-codegen-runtime.js';
import { nonMathBuiltins } from './cpu-runtime/non-math-builtins.js';

export function createHostRuntime(opts?: CodegenRuntimeOptions): CodegenRuntime {
  return createRuntimeOver({ B: nonMathBuiltins, L: {} }, opts);
}

export const HOST_BUILTINS: ReadonlySet<string> = new Set(Object.keys(nonMathBuiltins));
